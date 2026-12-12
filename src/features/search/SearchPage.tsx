import { formatPageRange } from '../../components/notes/pageRange'
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import type { KeyboardEvent as ReactKeyboardEvent } from 'react'
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { NOTE_KINDS, NOTE_KIND_LABELS, useAllTags, useCollections, useSources } from '../../data'
import type { NoteKind, Source } from '../../data'
import { SourceCover } from '../../components/library/SourceCover'
import {
  Badge,
  BookmarkIcon,
  Button,
  Chip,
  EmptyState,
  IconButton,
  Input,
  Page,
  PageHeader,
  SearchIcon,
  SegmentedControl,
  Select,
  Skeleton,
  usePrompt,
  useToast,
  type SegmentedOption,
} from '../../components/ui'
import { groupPdfHits, type PdfGroup } from './group'
import { searchHistory, useRecentSearches, useSavedSearches, type SavedSearch, type SearchFilters } from './history'
import { getSearchIndex } from './searchIndex'
import type { HitType, SearchHit, SearchResponse, SortMode } from './searchIndex'
import { SyntaxHelp } from './SyntaxHelp'
import { buildSnippet, highlight } from './text'
import type { Segment } from './text'
import { hasHardwareKeyboard } from '../../lib/hardwareKeyboard'
import styles from './SearchPage.module.css'

type Tab = 'all' | HitType

const TAB_LABELS: Record<Tab, string> = {
  all: 'Tümü',
  note: 'Notlar',
  source: 'Kaynaklar',
  pdf: 'PDF içi',
}
const TYPES: HitType[] = ['note', 'source', 'pdf']
const GROUP_PREVIEW = 8
const PAGE_SIZE = 50
const PDF_TOP = 3

function Marked({ segments }: { segments: Segment[] }) {
  return (
    <>
      {segments.map((s, i) => (s.hit ? <mark key={i}>{s.text}</mark> : <span key={i}>{s.text}</span>))}
    </>
  )
}

function pageLabel(h: SearchHit): string | null {
  if (h.page == null) return null
  return `s. ${formatPageRange(h.page, h.pageEnd)}`
}

/** Scrolls the active row into view (keyboard navigation). */
function useScrollActive(active: boolean) {
  const ref = useRef<HTMLAnchorElement>(null)
  useEffect(() => {
    if (active) ref.current?.scrollIntoView({ block: 'nearest' })
  }, [active])
  return ref
}

function NoteOrSourceRow({
  hit,
  active,
  id,
  source,
  onOpen,
}: {
  hit: SearchHit
  active: boolean
  id: string
  source?: Source
  onOpen: () => void
}) {
  const opts = useMemo(() => ({ terms: hit.terms, phrases: hit.phrases }), [hit.terms, hit.phrases])
  const title = useMemo(
    () => highlight(hit.title || (hit.type === 'note' ? 'Başlıksız not' : ''), opts),
    [hit.title, hit.type, opts],
  )
  const snippet = useMemo(() => buildSnippet(hit.text, opts, 160).segments, [hit.text, opts])
  const sourceTitle = useMemo(() => (hit.sourceTitle ? highlight(hit.sourceTitle, opts) : []), [hit.sourceTitle, opts])
  const ref = useScrollActive(active)
  const page = pageLabel(hit)
  const showSourceMeta = hit.type === 'note' && hit.sourceTitle

  return (
    <li>
      <Link
        ref={ref}
        id={id}
        to={hit.link}
        onClick={onOpen}
        className={`${styles.row} ${active ? styles.rowActive : ''}`}
        aria-current={active ? 'true' : undefined}
      >
        {hit.type === 'source' && source && <SourceCover source={source} size={44} className={styles.thumb} />}
        <div className={styles.rowBody}>
          <div className={styles.head}>
            {hit.type === 'note' ? (
              <Badge tone="primary" size="sm">
                {NOTE_KIND_LABELS[hit.kind ?? 'free']}
              </Badge>
            ) : (
              <Badge size="sm">Kaynak</Badge>
            )}
            <span className={styles.title}>
              <Marked segments={title} />
            </span>
          </div>
          {(showSourceMeta || (hit.type === 'note' && page)) && (
            <div className={styles.meta}>
              {showSourceMeta && <Marked segments={sourceTitle} />}
              {showSourceMeta && page && ' · '}
              {page}
            </div>
          )}
          {snippet.length > 0 && (
            <p className={styles.snippet}>
              <Marked segments={snippet} />
            </p>
          )}
          {hit.tags.length > 0 && (
            <div className={styles.tags}>
              {hit.tags.map((t) => (
                <Badge key={t} size="sm">
                  #{t}
                </Badge>
              ))}
            </div>
          )}
        </div>
      </Link>
    </li>
  )
}

/** One page hit of a PDF; the page text is read from IndexedDB for visible rows only. */
function PdfPageRow({
  hit,
  active,
  id,
  onOpen,
  text,
}: {
  hit: SearchHit
  active: boolean
  id: string
  onOpen: () => void
  text: string | undefined
}) {
  const opts = useMemo(() => ({ terms: hit.terms, phrases: hit.phrases }), [hit.terms, hit.phrases])
  const snippet = useMemo(() => (text ? buildSnippet(text, opts, 180).segments : []), [text, opts])
  const ref = useScrollActive(active)
  return (
    <li>
      <Link
        ref={ref}
        id={id}
        to={hit.link}
        onClick={onOpen}
        className={`${styles.pageRow} ${active ? styles.rowActive : ''}`}
        aria-current={active ? 'true' : undefined}
      >
        <span className={styles.pageNo}>{pageLabel(hit)}</span>
        {text === undefined ? (
          <Skeleton variant="text" width="80%" />
        ) : (
          <span className={styles.snippet}>
            <Marked segments={snippet} />
          </span>
        )}
      </Link>
    </li>
  )
}

/** Loads the texts of the visible PDF page hits (only those) from IndexedDB. */
function usePageTexts(hits: SearchHit[]): Map<string, string> {
  const index = getSearchIndex()
  const [texts, setTexts] = useState<Map<string, string>>(() => new Map())
  const idKey = hits.map((h) => h.pageTextId).join('|')
  useEffect(() => {
    let cancelled = false
    const ids = idKey ? idKey.split('|') : []
    void Promise.all(ids.map(async (id) => [id, await index.getPageText(id)] as const)).then((rows) => {
      if (cancelled || rows.length === 0) return
      setTexts((prev) => {
        const next = new Map(prev)
        for (const [id, t] of rows) next.set(id, t)
        return next
      })
    })
    return () => {
      cancelled = true
    }
  }, [idKey, index])
  return texts
}

const currentFilters = (kind: string, sourceId: string, tag: string, collectionId: string, sort: SortMode, tab: Tab): SearchFilters => ({
  k: kind,
  s: sourceId,
  g: tag,
  c: collectionId,
  o: sort === 'newest' ? 'newest' : '',
  t: tab === 'all' ? '' : tab,
})

export function SearchPage() {
  const index = getSearchIndex()
  const navigate = useNavigate()
  const toast = useToast()
  const prompt = usePrompt()
  const [params, setParams] = useSearchParams()
  const version = useSyncExternalStore(index.subscribe, index.getVersion)

  const urlQ = params.get('q') ?? ''
  const kind = (params.get('k') ?? '') as NoteKind | ''
  const sourceId = params.get('s') ?? ''
  const tag = params.get('g') ?? ''
  const collectionId = params.get('c') ?? ''
  const sort = (params.get('o') === 'newest' ? 'newest' : 'relevance') as SortMode
  const tab = (['note', 'source', 'pdf'].includes(params.get('t') ?? '') ? params.get('t') : 'all') as Tab

  const [input, setInput] = useState(urlQ)
  const [debounced, setDebounced] = useState(urlQ)
  const [limit, setLimit] = useState(PAGE_SIZE)
  const [active, setActive] = useState(0)
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set())
  const inputRef = useRef<HTMLInputElement>(null)
  const location = useLocation()
  // Focus (and so raise the on-screen keyboard) only for mouse or physical-keyboard users, or when opened by the shortcut.
  const wantsFocus = useRef(
    (location.state as { focus?: boolean } | null)?.focus === true ||
      window.matchMedia('(pointer: fine)').matches ||
      hasHardwareKeyboard(),
  )

  const sources = useSources()
  const tags = useAllTags()
  const collections = useCollections()
  const saved = useSavedSearches()
  const recent = useRecentSearches()
  const sourceMap = useMemo(() => new Map((sources ?? []).map((s) => [s.id, s])), [sources])

  // Build the index on first use and make sure it is consistent (also after other tabs/restores).
  useEffect(() => {
    void index.start().then(() => index.reconcile())
  }, [index])

  // Autofocus on arrival, and Ctrl/Cmd+K while already here.
  useEffect(() => {
    if (wantsFocus.current) inputRef.current?.focus()
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        inputRef.current?.focus()
        inputRef.current?.select()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  // The query last mirrored into the URL by this page; a different `q` means someone else navigated here
  // (e.g. the command palette's "all results" while already on /search) and the field must follow it.
  const lastWrittenQ = useRef(urlQ)
  useEffect(() => {
    if (urlQ === lastWrittenQ.current) return
    lastWrittenQ.current = urlQ
    setInput(urlQ)
    setDebounced(urlQ)
  }, [urlQ])

  // Debounce typing (~150ms) and mirror the query to the URL (replace: no history spam).
  useEffect(() => {
    const t = setTimeout(() => {
      setDebounced(input)
      // Nothing typed since the URL was last in sync: never write back over a newer URL
      // (e.g. a navigation that landed while this timer was pending).
      if (input === lastWrittenQ.current) return
      lastWrittenQ.current = input
      setParams(
        (prev) => {
          const next = new URLSearchParams(prev)
          if (input) next.set('q', input)
          else next.delete('q')
          return next
        },
        { replace: true },
      )
    }, 150)
    return () => clearTimeout(t)
  }, [input, setParams])

  const setParam = (key: string, value: string) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev)
        if (value) next.set(key, value)
        else next.delete(key)
        return next
      },
      { replace: true },
    )

  const searchParams = useMemo(
    () => ({ query: debounced, kind, sourceId, tag, collectionId, sort }),
    [debounced, kind, sourceId, tag, collectionId, sort],
  )
  const syncResponse = useMemo(() => {
    void version // re-run when the index content changes
    return index.search(searchParams)
  }, [index, version, searchParams])

  // Quoted phrases / exclusions need the page texts of PDF hits: verify asynchronously, hide PDF hits meanwhile.
  const verifyKey = `${version}|${JSON.stringify(searchParams)}`
  const [verified, setVerified] = useState<{ key: string; res: SearchResponse } | null>(null)
  useEffect(() => {
    if (!syncResponse.needsText) return
    let cancelled = false
    void index.searchFull(searchParams).then((res) => {
      if (!cancelled) setVerified({ key: verifyKey, res })
    })
    return () => {
      cancelled = true
    }
  }, [index, syncResponse, searchParams, verifyKey])
  const response: SearchResponse = useMemo(
    () =>
      !syncResponse.needsText
        ? syncResponse
        : verified?.key === verifyKey
          ? verified.res
          : { ...syncResponse, hits: syncResponse.hits.filter((h) => h.type !== 'pdf') },
    [syncResponse, verified, verifyKey],
  )

  const byType = useMemo(() => {
    const m: Record<HitType, SearchHit[]> = { note: [], source: [], pdf: [] }
    for (const h of response.hits) m[h.type].push(h)
    return m
  }, [response])
  const pdfGroups = useMemo(() => groupPdfHits(byType.pdf, { top: PDF_TOP, sort }), [byType.pdf, sort])

  // Visible groups, in display order.
  const groups = useMemo(() => {
    const types = tab === 'all' ? TYPES : [tab]
    return types
      .map((t) => {
        const cap = tab === 'all' ? GROUP_PREVIEW : limit
        if (t === 'pdf') {
          const shown = pdfGroups.slice(0, cap)
          return { type: t, total: pdfGroups.length, hits: [] as SearchHit[], pdf: shown, shown: shown.length }
        }
        const hits = byType[t].slice(0, cap)
        return { type: t, total: byType[t].length, hits, pdf: [] as PdfGroup[], shown: hits.length }
      })
      .filter((g) => g.total > 0)
  }, [byType, pdfGroups, tab, limit])

  // Flat list of keyboard-navigable hits (PDF groups contribute their visible page hits).
  const visiblePdfHits = (g: PdfGroup) => (expanded.has(g.key) ? g.all : g.top)
  const flat = useMemo(
    () =>
      groups.flatMap((g) =>
        g.type === 'pdf' ? g.pdf.flatMap((pg) => (expanded.has(pg.key) ? pg.all : pg.top)) : g.hits,
      ),
    [groups, expanded],
  )
  const activeIdx = Math.min(active, Math.max(0, flat.length - 1))
  const pdfFlat = useMemo(() => flat.filter((h) => h.type === 'pdf'), [flat])
  const pageTexts = usePageTexts(pdfFlat)
  const flatIndex = useMemo(() => new Map(flat.map((h, i) => [h.key, i])), [flat])

  // Reset selection/paging whenever the result set definition changes (derived during render).
  const resetKey = [debounced, kind, sourceId, tag, collectionId, sort, tab].join('\u0001')
  const [prevKey, setPrevKey] = useState(resetKey)
  if (prevKey !== resetKey) {
    setPrevKey(resetKey)
    setActive(0)
    setLimit(PAGE_SIZE)
    setExpanded(new Set())
  }

  const hasFilter = !!(kind || sourceId || tag || collectionId)
  const parsed = response.parsed
  const hasAnyFilter = hasFilter || parsed.hasOperators
  const total = response.isBrowse ? response.hits.length : byType.note.length + byType.source.length + pdfGroups.length

  // Remember searches that produced results and were left alone for a moment.
  useEffect(() => {
    if (debounced.trim().length < 2 || total === 0) return
    const t = setTimeout(() => searchHistory.addRecent(debounced), 1500)
    return () => clearTimeout(t)
  }, [debounced, total])
  const remember = () => searchHistory.addRecent(input)

  const onKeyDown = (e: ReactKeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setActive(Math.min(flat.length - 1, activeIdx + 1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setActive(Math.max(0, activeIdx - 1))
    } else if (e.key === 'Enter') {
      const hit = flat[activeIdx]
      remember()
      if (hit) {
        e.preventDefault()
        navigate(hit.link)
      }
    } else if (e.key === 'Escape' && input) {
      setInput('')
    }
  }

  const typeCounts: Record<Tab, number> = {
    all: byType.note.length + byType.source.length + pdfGroups.length,
    note: byType.note.length,
    source: byType.source.length,
    pdf: pdfGroups.length,
  }
  const clearFilters = () =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev)
        for (const k of ['k', 's', 'g', 'c']) next.delete(k)
        return next
      },
      { replace: true },
    )

  const tabOptions: SegmentedOption<Tab>[] = (['all', ...TYPES] as Tab[]).map((t) => ({
    value: t,
    label: (
      <>
        {TAB_LABELS[t]} <span className={styles.count}>{typeCounts[t]}</span>
      </>
    ),
  }))

  const sortedSources = useMemo(() => [...(sources ?? [])].sort((a, b) => a.title.localeCompare(b.title, 'tr')), [sources])
  const building = index.getStatus() === 'building'
  const filtersNow = currentFilters(kind, sourceId, tag, collectionId, sort, tab)

  async function onSave() {
    const query = input.trim()
    const name = await prompt({ title: 'Aramayı kaydet', label: 'Ad', defaultValue: query, confirmLabel: 'Kaydet', allowEmpty: true })
    if (name === null) return
    const entry = searchHistory.save({ name, query, filters: filtersNow })
    if (entry) toast.success(`“${entry.name}” kayıtlı aramalara eklendi.`)
    else toast.error('Boş bir arama kaydedilemez.')
  }

  function applySaved(s: SavedSearch) {
    setInput(s.query)
    setDebounced(s.query)
    setParams(
      () => {
        const next = new URLSearchParams()
        if (s.query) next.set('q', s.query)
        for (const [k, v] of Object.entries(s.filters)) if (v) next.set(k, v)
        return next
      },
      { replace: true },
    )
    inputRef.current?.focus()
  }

  function applyRecent(q: string) {
    setInput(q)
    setDebounced(q)
    inputRef.current?.focus()
  }

  const canSave = !!(input.trim() || hasFilter)
  const showLists = !input.trim() && (saved.length > 0 || recent.length > 0)

  const summary = response.isBrowse
    ? hasAnyFilter
      ? `Filtrelere uyan ${total} kayıt (en yeni önce)`
      : 'Son notlar'
    : `${total} sonuç`

  return (
    <Page>
      <PageHeader title="Ara" meta={building ? <Badge tone="info">Dizin hazırlanıyor…</Badge> : undefined} />
      <div className={styles.searchBox}>
        <div className={styles.inputRow}>
          <Input
            ref={inputRef}
            className={styles.inputWrap}
            type="search"
            autoComplete="off"
            autoCapitalize="off"
            autoCorrect="off"
            enterKeyHint="search"
            spellCheck={false}
            role="combobox"
            aria-expanded={flat.length > 0}
            aria-controls="search-results"
            aria-activedescendant={flat.length > 0 ? `res-${activeIdx}` : undefined}
            aria-label="Ara"
            placeholder="Not, kaynak veya PDF içinde arayın…  (“tam ifade” için tırnak kullanın)"
            leading={<SearchIcon size={18} aria-hidden="true" />}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={onKeyDown}
          />
          <SyntaxHelp />
          <IconButton
            label="Aramayı kaydet"
            icon={<BookmarkIcon size={18} />}
            pressed={searchHistory.isSaved(input, filtersNow)}
            disabled={!canSave}
            onClick={() => void onSave()}
          />
        </div>

        {parsed.hasOperators && (
          <div className={styles.operators} role="group" aria-label="Algılanan işleçler">
            {parsed.filters.tags.map((t) => (
              <Badge key={`t${t}`} tone="accent" size="sm">
                etiket: {t}
              </Badge>
            ))}
            {parsed.filters.kinds.map((k) => (
              <Badge key={`k${k}`} tone="accent" size="sm">
                tür: {NOTE_KIND_LABELS[k].toLocaleLowerCase('tr')}
              </Badge>
            ))}
            {parsed.filters.sourceTypes.map((t) => (
              <Badge key={`y${t}`} tone="accent" size="sm">
                tür: {t}
              </Badge>
            ))}
            {parsed.filters.sources.map((s) => (
              <Badge key={`s${s}`} tone="accent" size="sm">
                kaynak: {s}
              </Badge>
            ))}
            {parsed.filters.authors.map((a) => (
              <Badge key={`a${a}`} tone="accent" size="sm">
                yazar: {a}
              </Badge>
            ))}
            {parsed.filters.pages && (
              <Badge tone="accent" size="sm">
                sayfa: {parsed.filters.pages.from}
                {parsed.filters.pages.to !== parsed.filters.pages.from ? `-${parsed.filters.pages.to}` : ''}
              </Badge>
            )}
            {[...parsed.exclude.terms, ...parsed.exclude.phrases.map((p) => `“${p}”`)].map((x) => (
              <Badge key={`x${x}`} tone="danger" size="sm">
                hariç: {x}
              </Badge>
            ))}
            {parsed.invalid.map((x) => (
              <Badge key={`i${x}`} tone="danger" size="sm">
                anlaşılamadı: {x}
              </Badge>
            ))}
          </div>
        )}

        <div className={styles.tabs}>
          <SegmentedControl
            aria-label="Sonuç türü"
            options={tabOptions}
            value={tab}
            onChange={(t) => setParam('t', t === 'all' ? '' : t)}
            size="sm"
          />
        </div>

        <div className={styles.filters}>
          <Select aria-label="Not türü" value={kind} onChange={(e) => setParam('k', e.target.value)}>
            <option value="">Tüm not türleri</option>
            {NOTE_KINDS.map((k) => (
              <option key={k} value={k}>
                {NOTE_KIND_LABELS[k]}
              </option>
            ))}
          </Select>
          <Select aria-label="Kaynak" value={sourceId} onChange={(e) => setParam('s', e.target.value)}>
            <option value="">Tüm kaynaklar</option>
            {sortedSources.map((s) => (
              <option key={s.id} value={s.id}>
                {s.title}
              </option>
            ))}
          </Select>
          <Select aria-label="Etiket" value={tag} onChange={(e) => setParam('g', e.target.value)}>
            <option value="">Tüm etiketler</option>
            {(tags ?? []).map((t) => (
              <option key={t.tag} value={t.tag}>
                #{t.tag} ({t.count})
              </option>
            ))}
          </Select>
          <Select aria-label="Koleksiyon" value={collectionId} onChange={(e) => setParam('c', e.target.value)}>
            <option value="">Tüm koleksiyonlar</option>
            {(collections ?? []).map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>
          <Select aria-label="Sıralama" value={sort} onChange={(e) => setParam('o', e.target.value === 'newest' ? 'newest' : '')}>
            <option value="relevance">En alakalı</option>
            <option value="newest">En yeni</option>
          </Select>
          {hasFilter && (
            <Button size="sm" onClick={clearFilters}>
              Filtreleri temizle
            </Button>
          )}
        </div>
      </div>

      {showLists && (
        <div className={styles.lists}>
          {saved.length > 0 && (
            <section aria-label="Kayıtlı aramalar">
              <h2 className={styles.listTitle}>Kayıtlı aramalar</h2>
              <div className={styles.chips}>
                {saved.map((s) => (
                  <Chip
                    key={s.id}
                    icon={<BookmarkIcon size={14} />}
                    onClick={() => applySaved(s)}
                    onRemove={() => searchHistory.removeSaved(s.id)}
                    removeLabel={`“${s.name}” kaydını sil`}
                  >
                    {s.name}
                  </Chip>
                ))}
              </div>
            </section>
          )}
          {recent.length > 0 && (
            <section aria-label="Son aramalar">
              <h2 className={styles.listTitle}>
                Son aramalar
                <Button size="sm" variant="ghost" onClick={() => searchHistory.clearRecent()}>
                  Temizle
                </Button>
              </h2>
              <div className={styles.chips}>
                {recent.map((q) => (
                  <Chip
                    key={q}
                    icon={<SearchIcon size={14} />}
                    onClick={() => applyRecent(q)}
                    onRemove={() => searchHistory.removeRecent(q)}
                    removeLabel={`“${q}” aramasını sil`}
                  >
                    {q}
                  </Chip>
                ))}
              </div>
            </section>
          )}
        </div>
      )}

      <div className={styles.summary} aria-live="polite">
        <span>{summary}</span>
        {flat.length > 0 && <span>↑↓ ile gezinin, Enter ile açın</span>}
      </div>

      {groups.length === 0 ? (
        building ? (
          <div className={styles.skeletons} aria-busy="true">
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} height={72} />
            ))}
          </div>
        ) : response.isBrowse && !hasAnyFilter ? (
          <EmptyState icon={SearchIcon} title="Henüz not yok" text="Bir not oluşturduğunuzda burada görünür." />
        ) : (
          <EmptyState
            icon={SearchIcon}
            title="Sonuç bulunamadı"
            text={
              <ul className={styles.tips}>
                <li>Yazımı kontrol edin; Türkçe karakterler (ı, ş, ğ…) fark etmez.</li>
                <li>Daha az ya da daha genel kelime deneyin.</li>
                <li>Tam ifade aramak için tırnak kullanın: “saf akıl”.</li>
                {hasAnyFilter && <li>Filtreleri ya da işleçleri kaldırmayı deneyin.</li>}
                {tab !== 'all' && <li>“Tümü” sekmesine geçin.</li>}
              </ul>
            }
          />
        )
      ) : (
        <div id="search-results" role="listbox">
          {groups.map((g) => (
            <section key={g.type}>
              {tab === 'all' && (
                <h2 className={styles.groupTitle}>
                  <span>
                    {TAB_LABELS[g.type]} <span className={styles.count}>({g.total})</span>
                  </span>
                  {g.total > g.shown && (
                    <Button size="sm" onClick={() => setParam('t', g.type)}>
                      Tümünü göster
                    </Button>
                  )}
                </h2>
              )}
              <ul className={styles.list}>
                {g.type !== 'pdf' &&
                  g.hits.map((h) => {
                    const i = flatIndex.get(h.key) ?? 0
                    return (
                      <NoteOrSourceRow
                        key={h.key}
                        hit={h}
                        id={`res-${i}`}
                        active={i === activeIdx}
                        source={h.type === 'source' && h.sourceId ? sourceMap.get(h.sourceId) : undefined}
                        onOpen={remember}
                      />
                    )
                  })}
                {g.type === 'pdf' &&
                  g.pdf.map((pg) => {
                    const src = pg.sourceId ? sourceMap.get(pg.sourceId) : undefined
                    const open = expanded.has(pg.key)
                    return (
                      <li key={pg.key} className={styles.pdfGroup}>
                        <div className={styles.pdfHead}>
                          {src && <SourceCover source={src} size={44} className={styles.thumb} />}
                          <div className={styles.rowBody}>
                            <div className={styles.head}>
                              <Badge tone="danger" size="sm">
                                PDF
                              </Badge>
                              <span className={styles.title}>{pg.title}</span>
                            </div>
                            <div className={styles.meta}>{pg.all.length} sayfada eşleşme</div>
                          </div>
                        </div>
                        <ul className={styles.pageList}>
                          {visiblePdfHits(pg).map((h) => {
                            const i = flatIndex.get(h.key) ?? 0
                            return (
                              <PdfPageRow
                                key={h.key}
                                hit={h}
                                id={`res-${i}`}
                                active={i === activeIdx}
                                onOpen={remember}
                                text={pageTexts.get(h.pageTextId ?? '')}
                              />
                            )
                          })}
                        </ul>
                        {(pg.more > 0 || open) && (
                          <Button
                            size="sm"
                            variant="ghost"
                            className={styles.morePages}
                            onClick={() =>
                              setExpanded((prev) => {
                                const next = new Set(prev)
                                if (next.has(pg.key)) next.delete(pg.key)
                                else next.add(pg.key)
                                return next
                              })
                            }
                          >
                            {open ? 'Daha az göster' : `${pg.more} sayfada daha`}
                          </Button>
                        )}
                      </li>
                    )
                  })}
              </ul>
              {tab !== 'all' && g.total > g.shown && (
                <Button className={styles.more} onClick={() => setLimit(limit + PAGE_SIZE)}>
                  Daha fazla göster ({g.total - g.shown})
                </Button>
              )}
            </section>
          ))}
        </div>
      )}
    </Page>
  )
}
