import MiniSearch from 'minisearch'
import type { SearchResult as MsResult } from 'minisearch'
import { NOTE_KIND_LABELS, db } from '../../data'
import type { Note, NoteKind, PdfPageText, Source } from '../../data'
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
  /** Original text the snippet is built from. */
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
}

interface IndexDoc {
  id: string
  type: HitType
  title: string
  body: string
  tags: string
  meta: string
}

interface Rec {
  doc: IndexDoc
  type: HitType
  /** note id / source id / pdfPageText id */
  refId: string
  note?: Note
  source?: Source
  page?: PdfPageText
}

export type IndexStatus = 'idle' | 'building' | 'ready'

const CHUNK = 500
const FLUSH_DELAY = 200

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
  private unhook: (() => void)[] = []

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

  /** Build on first use, install change hooks. Safe to call many times. */
  start(): Promise<void> {
    if (!this.started) {
      this.started = true
      this.installHooks()
      this.building = this.build()
    }
    return this.building ?? Promise.resolve()
  }

  /** Cheap consistency check (e.g. after changes from another tab): rebuild if counts differ. */
  async reconcile(): Promise<void> {
    await this.start()
    await this.building
    const trashedFiles = await this.trashedFileIds()
    const [n, s, pAll, pTrashed] = await Promise.all([
      this.database.notes.filter((x) => !x.deletedAt).count(),
      this.database.sources.filter((x) => !x.deletedAt).count(),
      this.database.pdfPageTexts.count(),
      trashedFiles.length ? this.database.pdfPageTexts.where('fileId').anyOf(trashedFiles).count() : Promise.resolve(0),
    ])
    const p = pAll - pTrashed
    if (n !== this.counts.note || s !== this.counts.source || p !== this.counts.pdf) {
      this.building = this.build()
      await this.building
    }
  }

  destroy() {
    this.unhook.forEach((f) => f())
    this.unhook = []
    if (this.timer) clearTimeout(this.timer)
    this.timer = null
    this.started = false
  }

  private installHooks() {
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
  }

  private schedule() {
    if (this.timer) clearTimeout(this.timer)
    this.timer = setTimeout(() => {
      this.timer = null
      void this.flush()
    }, FLUSH_DELAY)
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

  /* --------------------------------- build -------------------------------- */

  private async build(): Promise<void> {
    this.status = 'building'
    this.ms = newMini()
    this.recs.clear()
    this.sources.clear()
    this.sourceByFile.clear()
    this.trashedFiles.clear()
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
      await this.addBatch(sources.map((s) => this.makeSourceRec(s)))
      const noteRecs: Rec[] = []
      for (const n of notes) noteRecs.push(this.makeNoteRec(n))
      await this.addBatch(noteRecs)
      this.emit()
      let last = ''
      for (;;) {
        const rows = await this.database.pdfPageTexts.where('id').above(last).limit(CHUNK).toArray()
        if (rows.length === 0) break
        last = rows[rows.length - 1].id
        await this.addBatch(rows.filter((p) => !trashedFiles.has(p.fileId)).map((p) => this.makePageRec(p)))
        this.emit()
        await yieldToUi()
      }
    } finally {
      this.status = 'ready'
      this.emit()
    }
  }

  private async addBatch(recs: Rec[]) {
    for (const r of recs) {
      this.recs.set(r.doc.id, r)
      this.counts[r.type]++
    }
    await this.ms.addAllAsync(
      recs.map((r) => r.doc),
      { chunkSize: 200 },
    )
  }

  private setSource(s: Source) {
    this.sources.set(s.id, s)
    if (s.pdfFileId) this.sourceByFile.set(s.pdfFileId, s)
  }

  private makeNoteRec(n: Note): Rec {
    const slim: Note = { ...n, content: null }
    return { doc: noteDoc(n, n.sourceId ? this.sources.get(n.sourceId) : undefined), type: 'note', refId: n.id, note: slim }
  }
  private makeSourceRec(s: Source): Rec {
    return { doc: sourceDoc(s), type: 'source', refId: s.id, source: s }
  }
  private makePageRec(p: PdfPageText): Rec {
    return { doc: pageDoc(p), type: 'pdf', refId: p.id, page: p }
  }

  /* ----------------------------- incremental ops -------------------------- */

  private removeRec(docId: string) {
    const old = this.recs.get(docId)
    if (!old) return
    try {
      this.ms.remove(old.doc)
    } catch {
      // not in index; ignore
    }
    this.recs.delete(docId)
    this.counts[old.type]--
  }
  private putRec(rec: Rec) {
    this.removeRec(rec.doc.id)
    this.recs.set(rec.doc.id, rec)
    this.counts[rec.type]++
    this.ms.add(rec.doc)
  }

  private async applyNote(id: string) {
    const n = await this.database.notes.get(id)
    if (!n || n.deletedAt) this.removeRec(`n:${id}`)
    else this.putRec(this.makeNoteRec(n))
  }
  private async trashedFileIds(): Promise<string[]> {
    const trashed = await this.database.sources.where('deletedAt').above(0).toArray()
    return trashed.filter((s) => s.pdfFileId).map((s) => s.pdfFileId!)
  }
  private async applyPage(id: string) {
    const p = await this.database.pdfPageTexts.get(id)
    if (!p || this.trashedFiles.has(p.fileId)) this.removeRec(`p:${id}`)
    else this.putRec(this.makePageRec(p))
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
      this.putRec(this.makeSourceRec(s))
    }
    // Notes embed the source title/authors: refresh them.
    const notes = await this.database.notes.where('sourceId').equals(id).toArray()
    for (const n of notes) if (!n.deletedAt) this.putRec(this.makeNoteRec(n))
    // A restored pdf source brings its page texts back.
    if (!old && s && !s.deletedAt && s.pdfFileId) {
      const pages = await this.database.pdfPageTexts.where('fileId').equals(s.pdfFileId).toArray()
      for (const p of pages) if (!this.recs.has(`p:${p.id}`)) this.putRec(this.makePageRec(p))
    }
  }

  /* --------------------------------- search ------------------------------- */

  private sourceOf(rec: Rec): Source | undefined {
    if (rec.type === 'source') return rec.source
    if (rec.type === 'note') return rec.note?.sourceId ? this.sources.get(rec.note.sourceId) : undefined
    return rec.page ? this.sourceByFile.get(rec.page.fileId) : undefined
  }

  private passes(rec: Rec, p: SearchParams): boolean {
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
    return true
  }

  private toHit(rec: Rec, score: number, terms: string[], phrases: string[]): SearchHit {
    const src = this.sourceOf(rec)
    if (rec.type === 'note') {
      const n = rec.note!
      return {
        key: rec.doc.id,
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
        key: rec.doc.id,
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
      key: rec.doc.id,
      type: 'pdf',
      link: `/pdf/${pg.fileId}?page=${pg.page}`,
      title: src?.title ?? 'PDF',
      score,
      ts: src?.updatedAt ?? 0,
      tags: src?.tags ?? [],
      sourceId: src?.id,
      sourceTitle: src?.title,
      page: pg.page,
      text: pg.text,
      terms,
      phrases,
    }
  }

  search(params: SearchParams): SearchResponse {
    const { terms, phrases } = parseQuery(params.query)
    const sort = params.sort ?? 'relevance'
    const hasFilter = !!(params.kind || params.sourceId || params.tag || params.collectionId)

    // Browse mode: no query => recent notes (and sources when filtering by source/tag/collection).
    if (terms.length === 0 && phrases.length === 0) {
      const hits: SearchHit[] = []
      for (const rec of this.recs.values()) {
        if (rec.type === 'pdf') continue
        if (rec.type === 'source' && (params.kind || !hasFilter)) continue
        if (!this.passes(rec, params)) continue
        hits.push(this.toHit(rec, 0, [], []))
      }
      hits.sort((a, b) => b.ts - a.ts)
      return { hits, terms, phrases, isBrowse: true }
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
    if (specs.length === 0) return { hits: [], terms, phrases, isBrowse: false }
    const queries = specs.map(({ term, prefix }) => ({
      queries: [term],
      prefix,
      fuzzy: term.length >= 4 ? 0.2 : false,
    }))
    const raw: MsResult[] = this.ms.search({ combineWith: 'AND', queries })

    const hits: SearchHit[] = []
    for (const r of raw) {
      const rec = this.recs.get(r.id as string)
      if (!rec || !this.passes(rec, params)) continue
      if (phrases.length > 0) {
        const d = rec.doc
        const hay = foldTurkish(`${d.title}\n${d.body}\n${d.tags}\n${d.meta}`)
        if (!phrases.every((ph) => textContainsPhrase(hay, ph))) continue
      }
      const hl = [...new Set([...terms, ...r.terms])]
      hits.push(this.toHit(rec, r.score, hl, phrases))
    }
    if (sort === 'newest') hits.sort((a, b) => b.ts - a.ts || b.score - a.score)
    return { hits, terms, phrases, isBrowse: false }
  }
}

let singleton: SearchIndex | null = null
export function getSearchIndex(): SearchIndex {
  singleton ??= new SearchIndex()
  return singleton
}
