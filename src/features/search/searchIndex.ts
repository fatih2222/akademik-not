import Dexie from 'dexie'
import MiniSearch from 'minisearch'
import type { SearchResult as MsResult } from 'minisearch'
import { NOTE_KIND_LABELS, db } from '../../data'
import type { Note, NoteKind, PdfPageText, Source } from '../../data'
import { pageInRange, pagesEmpty, parseSearchInput, type OperatorFilters, type ParsedInput } from './operators'
import { foldTurkish, keepTerm, parseQuery, textContainsPhrase, tokenize } from './text'

export type HitType = 'note' | 'source' | 'pdf'
export type SortMode = 'relevance' | 'newest'

export interface SearchParams {
  query: string
  kind?: NoteKind | ''
  sourceId?: string
  tag?: string
  collectionId?: string
  sort?: SortMode
}

export interface SearchHit {
  key: string
  type: HitType
  link: string
  title: string
  score: number
  ts: number
  kind?: NoteKind
  tags: string[]
  sourceId?: string
  sourceTitle?: string
  page?: number
  pageEnd?: number
  /** pdf hits: id of the PdfFile (open with /pdf/<fileId>?page=n). */
  fileId?: string
  /** pdf hits: id of the page-text record; load the text with SearchIndex.getPageText(). */
  pageTextId?: string
  /**
   * Original text the snippet is built from. Empty for PDF page hits: the page text is NOT kept in
   * memory, fetch it for visible rows with SearchIndex.getPageText(hit.pageTextId).
   */
  text: string
  /** Folded terms to highlight (matched index terms + query terms). */
  terms: string[]
  phrases: string[]
}

export interface SearchResponse {
  hits: SearchHit[]
  /** Folded query terms / phrases (for highlighting). */
  terms: string[]
  phrases: string[]
  isBrowse: boolean
  /** Parsed operators / exclusions of the query. */
  parsed: ParsedInput
  /**
   * True when PDF hits still have to be verified against their page text (quoted phrases or
   * exclusions); `searchFull()` does that. The sync `search()` leaves such PDF hits unverified.
   */
  needsText: boolean
}

interface IndexDoc {
  id: string
  type: HitType
  title: string
  body: string
  tags: string
  meta: string
}

/** Page-text reference WITHOUT the text (kept out of memory; MiniSearch holds the tokens). */
type PageRef = Pick<PdfPageText, 'id' | 'fileId' | 'page'>

interface Rec {
  /** Index document id (`n:`, `s:` or `p:` + record id). */
  id: string
  type: HitType
  /** note id / source id / pdfPageText id */
  refId: string
  note?: Note
  source?: Source
  page?: PageRef
}

export type IndexStatus = 'idle' | 'building' | 'ready'

const CHUNK = 500
const FLUSH_DELAY = 200
/** Debounce for cross-tab / restore driven resyncs. */
const SYNC_DELAY = 300
/** More differences than this => rebuild the whole index instead of patching. */
const REBUILD_THRESHOLD = 1500
const PAGE_CACHE = 120
const WATCHED_TABLES = new Set(['notes', 'sources', 'pdfPageTexts'])

const yieldToUi = () => new Promise<void>((r) => setTimeout(r, 0))

function newMini(): MiniSearch<IndexDoc> {
  return new MiniSearch<IndexDoc>({
    fields: ['title', 'body', 'tags', 'meta'],
    tokenize,
    processTerm: (t) => (keepTerm(t) ? t : null),
    searchOptions: { boost: { title: 3, tags: 2, meta: 1.5 }, combineWith: 'AND' },
  })
}

function noteDoc(n: Note, src: Source | undefined): IndexDoc {
  const pages =
    n.pageStart != null ? `s. ${n.pageStart}${n.pageEnd != null && n.pageEnd !== n.pageStart ? `-${n.pageEnd}` : ''}` : ''
  return {
    id: `n:${n.id}`,
    type: 'note',
    title: n.title,
    body: n.plainText,
    tags: n.tags.join(' '),
    meta: [src?.title, src?.authors.join(' '), NOTE_KIND_LABELS[n.kind], pages].filter(Boolean).join(' '),
  }
}

function sourceDoc(s: Source): IndexDoc {
  return {
    id: `s:${s.id}`,
    type: 'source',
    title: s.title,
    body: [s.publisher, s.year, s.isbn].filter((x) => x != null && x !== '').join(' '),
    tags: s.tags.join(' '),
    meta: s.authors.join(' '),
  }
}

function pageDoc(p: PdfPageText): IndexDoc {
  return { id: `p:${p.id}`, type: 'pdf', title: '', body: p.text, tags: '', meta: '' }
}

type Db = typeof db

export class SearchIndex {
  private ms = newMini()
  private recs = new Map<string, Rec>()
  private sources = new Map<string, Source>()
  private sourceByFile = new Map<string, Source>()
  /** pdfFileIds of trashed sources (their page texts are not indexed). */
  private trashedFiles = new Set<string>()
  private counts: Record<HitType, number> = { note: 0, source: 0, pdf: 0 }
  private version = 0
  private status: IndexStatus = 'idle'
  private listeners = new Set<() => void>()
  private building: Promise<void> | null = null
  private started = false
  private dirty = { notes: new Set<string>(), sources: new Set<string>(), pages: new Set<string>() }
  private timer: ReturnType<typeof setTimeout> | null = null
  private syncTimer: ReturnType<typeof setTimeout> | null = null
  private syncing: Promise<void> | null = null
  private resync = false
  private unhook: (() => void)[] = []
  private pageCache = new Map<string, string>()

  private readonly database: Db

  constructor(database: Db = db) {
    this.database = database
  }

  /* ------------------------------- store api ------------------------------ */

  subscribe = (fn: () => void) => {
    this.listeners.add(fn)
    return () => this.listeners.delete(fn)
  }
  getVersion = () => this.version
  getStatus = () => this.status
  private emit() {
    this.version++
    this.listeners.forEach((l) => l())
  }

  /* -------------------------------- lifecycle ----------------------------- */

  /** Build on first use, install change listeners. Safe to call many times. */
  start(): Promise<void> {
    if (!this.started) {
      this.started = true
      this.installHooks()
      this.building = this.build().then(() => this.scheduleSync())
    }
    return this.building ?? Promise.resolve()
  }

  /**
   * Brings the index in line with the database: patches differences (changed `updatedAt`, missing or
   * extra records) found by comparing cheap index reads. Catches edits from other tabs/windows and
   * restores; falls back to a full rebuild when too much changed.
   */
  async reconcile(): Promise<void> {
    await this.start()
    await this.building
    await this.syncFromDb()
  }

  /** Throws the index away and rebuilds it from the database. */
  async rebuild(): Promise<void> {
    await this.start()
    await this.building?.catch(() => {})
    this.building = this.build()
    await this.building
  }

  destroy() {
    this.unhook.forEach((f) => f())
    this.unhook = []
    if (this.timer) clearTimeout(this.timer)
    if (this.syncTimer) clearTimeout(this.syncTimer)
    this.timer = null
    this.syncTimer = null
    this.started = false
  }

  private installHooks() {
    // 1) Fast path: per-record hooks of THIS connection (instant incremental updates).
    const watch = (table: 'notes' | 'sources' | 'pdfPageTexts', set: Set<string>) => {
      const t = this.database[table] as unknown as {
        hook: (name: string, fn?: (...a: unknown[]) => unknown) => { subscribe: (f: unknown) => void; unsubscribe: (f: unknown) => void }
      }
      const onCreate = (primKey: unknown, obj: unknown) => {
        set.add(String((obj as { id?: string })?.id ?? primKey))
        this.schedule()
      }
      const onUpdate = (_mods: unknown, primKey: unknown) => {
        set.add(String(primKey))
        this.schedule()
      }
      const onDelete = (primKey: unknown) => {
        set.add(String(primKey))
        this.schedule()
      }
      t.hook('creating').subscribe(onCreate)
      t.hook('updating').subscribe(onUpdate)
      t.hook('deleting').subscribe(onDelete)
      this.unhook.push(() => {
        t.hook('creating').unsubscribe(onCreate)
        t.hook('updating').unsubscribe(onUpdate)
        t.hook('deleting').unsubscribe(onDelete)
      })
    }
    watch('notes', this.dirty.notes)
    watch('sources', this.dirty.sources)
    watch('pdfPageTexts', this.dirty.pages)

    // 2) Robust path: Dexie's global `storagemutated` event fires after EVERY committed write
    // transaction, also from other tabs/windows and from other connections (hooks do not), and for
    // bulk operations such as a backup restore. It only marks the index dirty; syncFromDb() diffs.
    const prefix = `idb://${this.database.name}/`
    const onMutated = (parts: Record<string, unknown>) => {
      for (const key of Object.keys(parts)) {
        if (!key.startsWith(prefix)) continue
        if (WATCHED_TABLES.has(key.slice(prefix.length).split('/')[0])) {
          this.scheduleSync()
          return
        }
      }
    }
    Dexie.on.storagemutated.subscribe(onMutated)
    this.unhook.push(() => Dexie.on.storagemutated.unsubscribe(onMutated))
  }

  private schedule() {
    if (this.timer) clearTimeout(this.timer)
    this.timer = setTimeout(() => {
      this.timer = null
      void this.flush()
    }, FLUSH_DELAY)
  }

  private scheduleSync() {
    if (!this.started) return
    if (this.syncTimer) clearTimeout(this.syncTimer)
    this.syncTimer = setTimeout(() => {
      this.syncTimer = null
      void this.flush().then(() => this.syncFromDb()).catch(() => {})
    }, SYNC_DELAY)
  }

  /** Applies pending incremental changes. */
  async flush(): Promise<void> {
    if (this.building) await this.building.catch(() => {})
    const { notes, sources, pages } = this.dirty
    if (notes.size + sources.size + pages.size === 0) return
    const nIds = [...notes]
    const sIds = [...sources]
    const pIds = [...pages]
    notes.clear()
    sources.clear()
    pages.clear()
    try {
      for (const id of sIds) await this.applySource(id)
      for (const id of nIds) await this.applyNote(id)
      for (const id of pIds) await this.applyPage(id)
    } catch {
      // On any inconsistency fall back to a full rebuild.
      this.building = this.build()
      await this.building
      return
    }
    this.emit()
  }

  /**
   * Diff-based resync (see reconcile()). Compares per-record `updatedAt` stamps and key sets, which are
   * cheap index/key reads, so autosave-heavy sessions do not re-read note bodies. PDF page texts are
   * treated as immutable per id (`<fileId>:<page>`): only additions/removals are detected.
   */
  async syncFromDb(): Promise<void> {
    if (this.syncing) {
      this.resync = true
      return this.syncing
    }
    this.syncing = (async () => {
      do {
        this.resync = false
        await this.syncOnce()
      } while (this.resync)
    })().finally(() => {
      this.syncing = null
    })
    return this.syncing
  }

  private async syncOnce(): Promise<void> {
    if (this.building) await this.building.catch(() => {})
    const d = this.database
    const snap = await d.transaction('r', d.notes, d.sources, d.pdfPageTexts, async () => {
      const byStamp = d.notes.orderBy('updatedAt')
      return {
        noteIds: await byStamp.primaryKeys(),
        noteStamps: await d.notes.orderBy('updatedAt').keys(),
        trashedNotes: new Set(await d.notes.where('deletedAt').above(0).primaryKeys()),
        sources: await d.sources.toArray(),
        pageIds: await d.pdfPageTexts.toCollection().primaryKeys(),
      }
    })

    // trashed pdf files (needed before page decisions)
    const trashedFiles = new Set<string>()
    for (const s of snap.sources) if (s.deletedAt && s.pdfFileId) trashedFiles.add(s.pdfFileId)
    const trashedChanged = trashedFiles.size !== this.trashedFiles.size || [...trashedFiles].some((f) => !this.trashedFiles.has(f))

    const sourceIds = new Set<string>()
    const sourceTodo: string[] = []
    for (const s of snap.sources) {
      sourceIds.add(s.id)
      const known = this.sources.get(s.id)
      if (s.deletedAt) {
        if (known) sourceTodo.push(s.id)
      } else if (!known || known.updatedAt !== s.updatedAt) sourceTodo.push(s.id)
    }
    for (const id of this.sources.keys()) if (!sourceIds.has(id)) sourceTodo.push(id)

    const noteTodo: string[] = []
    const liveNotes = new Set<string>()
    snap.noteIds.forEach((id, i) => {
      if (snap.trashedNotes.has(id)) return
      liveNotes.add(id)
      const rec = this.recs.get(`n:${id}`)
      if (!rec || rec.note?.updatedAt !== snap.noteStamps[i]) noteTodo.push(id)
    })
    for (const rec of this.recs.values()) if (rec.type === 'note' && !liveNotes.has(rec.refId)) noteTodo.push(rec.refId)

    const pageTodo: string[] = []
    const livePages = new Set<string>()
    for (const id of snap.pageIds) {
      livePages.add(id)
      if (this.recs.has(`p:${id}`)) continue
      const fileId = id.slice(0, id.lastIndexOf(':'))
      if (!trashedFiles.has(fileId)) pageTodo.push(id)
    }
    for (const rec of this.recs.values()) {
      if (rec.type === 'pdf' && (!livePages.has(rec.refId) || trashedFiles.has(rec.page?.fileId ?? ''))) pageTodo.push(rec.refId)
    }

    const total = sourceTodo.length + noteTodo.length + pageTodo.length
    if (total === 0 && !trashedChanged) return
    if (total > REBUILD_THRESHOLD) {
      this.building = this.build()
      await this.building
      return
    }
    try {
      this.trashedFiles = trashedFiles
      for (const id of sourceTodo) await this.applySource(id)
      for (const id of noteTodo) await this.applyNote(id)
      let n = 0
      for (const id of pageTodo) {
        await this.applyPage(id)
        if (++n % 200 === 0) await yieldToUi()
      }
    } catch {
      this.building = this.build()
      await this.building
      return
    }
    this.emit()
  }

  /* --------------------------------- build -------------------------------- */

  private async build(): Promise<void> {
    this.status = 'building'
    this.ms = newMini()
    this.recs.clear()
    this.sources.clear()
    this.sourceByFile.clear()
    this.trashedFiles.clear()
    this.pageCache.clear()
    this.counts = { note: 0, source: 0, pdf: 0 }
    this.emit()
    try {
      const [allSources, allNotes] = await Promise.all([this.database.sources.toArray(), this.database.notes.toArray()])
      // Trashed rows are not searchable.
      const sources = allSources.filter((s) => !s.deletedAt)
      const notes = allNotes.filter((n) => !n.deletedAt)
      const trashedFiles = this.trashedFiles
      for (const s of allSources) if (s.deletedAt && s.pdfFileId) trashedFiles.add(s.pdfFileId)
      for (const s of sources) this.setSource(s)
      await this.addBatch(
        sources.map((s) => this.makeSourceRec(s)),
        sources.map(sourceDoc),
      )
      await this.addBatch(
        notes.map((n) => this.makeNoteRec(n)),
        notes.map((n) => noteDoc(n, n.sourceId ? this.sources.get(n.sourceId) : undefined)),
      )
      this.emit()
      let last = ''
      for (;;) {
        const rows = await this.database.pdfPageTexts.where('id').above(last).limit(CHUNK).toArray()
        if (rows.length === 0) break
        last = rows[rows.length - 1].id
        const keep = rows.filter((p) => !trashedFiles.has(p.fileId))
        // The text goes into MiniSearch only; records keep just ids/page numbers.
        await this.addBatch(keep.map((p) => this.makePageRec(p)), keep.map(pageDoc))
        this.emit()
        await yieldToUi()
      }
    } finally {
      this.status = 'ready'
      this.emit()
    }
  }

  private async addBatch(recs: Rec[], docs: IndexDoc[]) {
    for (const r of recs) {
      this.recs.set(r.id, r)
      this.counts[r.type]++
    }
    await this.ms.addAllAsync(docs, { chunkSize: 200 })
  }

  private setSource(s: Source) {
    this.sources.set(s.id, s)
    if (s.pdfFileId) this.sourceByFile.set(s.pdfFileId, s)
  }

  private makeNoteRec(n: Note): Rec {
    const slim: Note = { ...n, content: null }
    return { id: `n:${n.id}`, type: 'note', refId: n.id, note: slim }
  }
  private makeSourceRec(s: Source): Rec {
    return { id: `s:${s.id}`, type: 'source', refId: s.id, source: s }
  }
  private makePageRec(p: PdfPageText): Rec {
    return { id: `p:${p.id}`, type: 'pdf', refId: p.id, page: { id: p.id, fileId: p.fileId, page: p.page } }
  }

  /* ----------------------------- incremental ops -------------------------- */

  private removeRec(docId: string) {
    const old = this.recs.get(docId)
    if (!old) return
    // discard() needs only the id (no original text), so no document copies are retained.
    try {
      if (this.ms.has(docId)) this.ms.discard(docId)
    } catch {
      // not in index; ignore
    }
    this.recs.delete(docId)
    this.counts[old.type]--
  }
  private putRec(rec: Rec, doc: IndexDoc) {
    this.removeRec(rec.id)
    this.recs.set(rec.id, rec)
    this.counts[rec.type]++
    this.ms.add(doc)
  }

  private async applyNote(id: string) {
    const n = await this.database.notes.get(id)
    if (!n || n.deletedAt) this.removeRec(`n:${id}`)
    else this.putNote(n)
  }
  private putNote(n: Note) {
    this.putRec(this.makeNoteRec(n), noteDoc(n, n.sourceId ? this.sources.get(n.sourceId) : undefined))
  }
  private async applyPage(id: string) {
    const p = await this.database.pdfPageTexts.get(id)
    if (!p || this.trashedFiles.has(p.fileId)) this.removeRec(`p:${id}`)
    else this.putRec(this.makePageRec(p), pageDoc(p))
    this.pageCache.delete(id)
  }
  private async applySource(id: string) {
    const old = this.sources.get(id)
    const s = await this.database.sources.get(id)
    if (old?.pdfFileId) this.sourceByFile.delete(old.pdfFileId)
    if (s?.pdfFileId) {
      if (s.deletedAt) this.trashedFiles.add(s.pdfFileId)
      else this.trashedFiles.delete(s.pdfFileId)
    }
    if (!s || s.deletedAt) {
      this.sources.delete(id)
      this.removeRec(`s:${id}`)
      // Drop the page texts of a trashed/removed pdf source.
      const fileId = s?.pdfFileId ?? old?.pdfFileId
      if (fileId) {
        for (const [docId, rec] of [...this.recs]) if (rec.type === 'pdf' && rec.page?.fileId === fileId) this.removeRec(docId)
      }
    } else {
      this.setSource(s)
      this.putRec(this.makeSourceRec(s), sourceDoc(s))
    }
    // Notes embed the source title/authors: refresh them.
    const notes = await this.database.notes.where('sourceId').equals(id).toArray()
    for (const n of notes) if (!n.deletedAt) this.putNote(n)
    // A restored pdf source brings its page texts back.
    if (!old && s && !s.deletedAt && s.pdfFileId) {
      const pages = await this.database.pdfPageTexts.where('fileId').equals(s.pdfFileId).toArray()
      for (const p of pages) if (!this.recs.has(`p:${p.id}`)) this.putRec(this.makePageRec(p), pageDoc(p))
    }
  }

  /* ------------------------------- page text ------------------------------ */

  /** Text of one PDF page, read from IndexedDB on demand (small LRU cache). */
  async getPageText(id: string): Promise<string> {
    const cached = this.pageCache.get(id)
    if (cached !== undefined) {
      this.pageCache.delete(id)
      this.pageCache.set(id, cached)
      return cached
    }
    const row = await this.database.pdfPageTexts.get(id)
    const text = row?.text ?? ''
    this.pageCache.set(id, text)
    if (this.pageCache.size > PAGE_CACHE) this.pageCache.delete(this.pageCache.keys().next().value as string)
    return text
  }

  /* --------------------------------- search ------------------------------- */

  private sourceOf(rec: Rec): Source | undefined {
    if (rec.type === 'source') return rec.source
    if (rec.type === 'note') return rec.note?.sourceId ? this.sources.get(rec.note.sourceId) : undefined
    return rec.page ? this.sourceByFile.get(rec.page.fileId) : undefined
  }

  private passes(rec: Rec, p: SearchParams, f: OperatorFilters): boolean {
    const src = this.sourceOf(rec)
    if (p.kind && (rec.type !== 'note' || rec.note?.kind !== p.kind)) return false
    if (p.sourceId && src?.id !== p.sourceId) return false
    if (p.tag) {
      const tags = rec.type === 'note' ? rec.note!.tags : src?.tags
      if (!tags?.includes(p.tag)) return false
    }
    if (p.collectionId) {
      const cols = rec.type === 'note' ? rec.note!.collectionIds : src?.collectionIds
      if (!cols?.includes(p.collectionId)) return false
    }
    return this.passesOperators(rec, src, f)
  }

  private passesOperators(rec: Rec, src: Source | undefined, f: OperatorFilters): boolean {
    if (f.kinds.length || f.sourceTypes.length) {
      const ok = rec.type === 'note' ? f.kinds.includes(rec.note!.kind) : !!src && f.sourceTypes.includes(src.type)
      if (!ok) return false
    }
    if (f.tags.length) {
      const tags = (rec.type === 'note' ? rec.note!.tags : src?.tags)?.map(foldTurkish) ?? []
      if (!f.tags.every((t) => tags.some((x) => x === t || x.startsWith(t)))) return false
    }
    if (f.sources.length) {
      if (!src) return false
      const title = foldTurkish(src.title)
      if (!f.sources.every((t) => title.includes(t))) return false
    }
    if (f.authors.length) {
      if (!src) return false
      const authors = src.authors.map(foldTurkish)
      if (!f.authors.every((a) => authors.some((x) => x.includes(a)))) return false
    }
    if (f.pages) {
      if (pagesEmpty(f)) return false
      if (rec.type === 'note') {
        if (!pageInRange(f.pages, rec.note!.pageStart, rec.note!.pageEnd)) return false
      } else if (rec.type === 'pdf') {
        if (!pageInRange(f.pages, rec.page?.page)) return false
      } else return false
    }
    return true
  }

  /** Searchable text of a record that is kept in memory (notes, sources). */
  private docTextOf(rec: Rec): string {
    const d = rec.type === 'note' ? noteDoc(rec.note!, this.sourceOf(rec)) : sourceDoc(rec.source!)
    return `${d.title}\n${d.body}\n${d.tags}\n${d.meta}`
  }

  private toHit(rec: Rec, score: number, terms: string[], phrases: string[]): SearchHit {
    const src = this.sourceOf(rec)
    if (rec.type === 'note') {
      const n = rec.note!
      return {
        key: rec.id,
        type: 'note',
        link: `/notes/${n.id}`,
        title: n.title,
        score,
        ts: n.updatedAt,
        kind: n.kind,
        tags: n.tags,
        sourceId: src?.id,
        sourceTitle: src?.title,
        page: n.pageStart,
        pageEnd: n.pageEnd,
        text: n.plainText,
        terms,
        phrases,
      }
    }
    if (rec.type === 'source') {
      const s = rec.source!
      return {
        key: rec.id,
        type: 'source',
        link: `/sources/${s.id}`,
        title: s.title,
        score,
        ts: s.updatedAt,
        tags: s.tags,
        sourceId: s.id,
        text: [s.authors.join(', '), s.publisher, s.year].filter((x) => x != null && x !== '').join(' · '),
        terms,
        phrases,
      }
    }
    const pg = rec.page!
    return {
      key: rec.id,
      type: 'pdf',
      link: `/pdf/${pg.fileId}?page=${pg.page}`,
      title: src?.title ?? 'PDF',
      score,
      ts: src?.updatedAt ?? 0,
      tags: src?.tags ?? [],
      sourceId: src?.id,
      sourceTitle: src?.title,
      fileId: pg.fileId,
      pageTextId: pg.id,
      page: pg.page,
      text: '',
      terms,
      phrases,
    }
  }

  /** True when the text matches the query's quoted phrases and none of its exclusions. */
  private textOk(text: string, phrases: string[], parsed: ParsedInput): boolean {
    const folded = foldTurkish(text)
    if (!phrases.every((ph) => textContainsPhrase(folded, ph))) return false
    const { terms, phrases: exPh } = parsed.exclude
    if (terms.length) {
      const words = new Set(tokenize(folded))
      if (terms.some((t) => words.has(t))) return false
    }
    return !exPh.some((ph) => textContainsPhrase(folded, ph))
  }

  /**
   * Synchronous search. Operators (see operators.ts) are parsed from `params.query`. PDF page hits are
   * NOT verified against quoted phrases / exclusions here (their text is not in memory): when
   * `response.needsText` is true use `searchFull()`.
   */
  search(params: SearchParams): SearchResponse {
    const parsed = parseSearchInput(params.query)
    const { terms, phrases } = parseQuery(parsed.text)
    const sort = params.sort ?? 'relevance'
    const f = parsed.filters
    const hasFilter = !!(params.kind || params.sourceId || params.tag || params.collectionId || parsed.hasOperators)
    const checkText = phrases.length > 0 || parsed.exclude.terms.length > 0 || parsed.exclude.phrases.length > 0

    // Browse mode: no query terms => recent notes (and sources when filtering by source/tag/collection).
    if (terms.length === 0 && phrases.length === 0) {
      const hits: SearchHit[] = []
      const noKindOnlyFilter = params.kind || (f.kinds.length > 0 && f.sourceTypes.length === 0)
      for (const rec of this.recs.values()) {
        if (rec.type === 'pdf') continue
        if (rec.type === 'source' && (noKindOnlyFilter || !hasFilter)) continue
        if (!this.passes(rec, params, f)) continue
        if (checkText && !this.textOk(this.docTextOf(rec), [], parsed)) continue
        hits.push(this.toHit(rec, 0, [], []))
      }
      hits.sort((a, b) => b.ts - a.ts)
      return { hits, terms, phrases, isBrowse: true, parsed, needsText: false }
    }

    // Build the AND query: last free term is a prefix, fuzzy for terms >= 4 chars.
    const specs: { term: string; prefix: boolean }[] = terms.map((t, i) => ({
      term: t,
      prefix: i === terms.length - 1,
    }))
    for (const ph of phrases) {
      const toks = ph.split(' ').filter(keepTerm)
      toks.forEach((t, i) => specs.push({ term: t, prefix: i === toks.length - 1 }))
    }
    if (specs.length === 0) return { hits: [], terms, phrases, isBrowse: false, parsed, needsText: false }
    const queries = specs.map(({ term, prefix }) => ({
      queries: [term],
      prefix,
      fuzzy: term.length >= 4 ? 0.2 : false,
    }))
    const raw: MsResult[] = this.ms.search({ combineWith: 'AND', queries })

    const hits: SearchHit[] = []
    let needsText = false
    for (const r of raw) {
      const rec = this.recs.get(r.id as string)
      if (!rec || !this.passes(rec, params, f)) continue
      if (checkText) {
        if (rec.type === 'pdf') needsText = true
        else if (!this.textOk(this.docTextOf(rec), phrases, parsed)) continue
      }
      const hl = [...new Set([...terms, ...r.terms])]
      hits.push(this.toHit(rec, r.score, hl, phrases))
    }
    if (sort === 'newest') hits.sort((a, b) => b.ts - a.ts || b.score - a.score)
    return { hits, terms, phrases, isBrowse: false, parsed, needsText }
  }

  /** Like search(), but also verifies PDF page hits against quoted phrases / exclusions (reads page texts from IndexedDB). */
  async searchFull(params: SearchParams): Promise<SearchResponse> {
    const res = this.search(params)
    if (!res.needsText) return res
    const pdf = res.hits.filter((h) => h.type === 'pdf')
    const ok = new Set<string>()
    for (let i = 0; i < pdf.length; i += 200) {
      const chunk = pdf.slice(i, i + 200)
      const rows = await this.database.pdfPageTexts.bulkGet(chunk.map((h) => h.pageTextId!))
      chunk.forEach((h, k) => {
        const text = rows[k]?.text
        if (text !== undefined && this.textOk(text, res.phrases, res.parsed)) ok.add(h.key)
      })
    }
    return { ...res, hits: res.hits.filter((h) => h.type !== 'pdf' || ok.has(h.key)), needsText: false }
  }
}

let singleton: SearchIndex | null = null
export function getSearchIndex(): SearchIndex {
  singleton ??= new SearchIndex()
  return singleton
}
