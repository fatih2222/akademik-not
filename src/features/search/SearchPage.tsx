import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import type { KeyboardEvent as ReactKeyboardEvent } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { NOTE_KINDS, NOTE_KIND_LABELS, useAllTags, useCollections, useSources } from '../../data'
import type { NoteKind } from '../../data'
import { getSearchIndex } from './searchIndex'
import type { HitType, SearchHit, SortMode } from './searchIndex'
import { buildSnippet, highlight } from './text'
import type { Segment } from './text'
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

function Marked({ segments }: { segments: Segment[] }) {
  return (
    <>
      {segments.map((s, i) => (s.hit ? <mark key={i}>{s.text}</mark> : <span key={i}>{s.text}</span>))}
    </>
  )
}

function pageLabel(h: SearchHit): string | null {
  if (h.page == null) return null
  return h.pageEnd != null && h.pageEnd !== h.page ? `s. ${h.page}-${h.pageEnd}` : `s. ${h.page}`
}

function ResultRow({ hit, active, id }: { hit: SearchHit; active: boolean; id: string }) {
  const opts = useMemo(() => ({ terms: hit.terms, phrases: hit.phrases }), [hit.terms, hit.phrases])
  const title = useMemo(
    () => highlight(hit.title || (hit.type === 'note' ? 'Başlıksız not' : ''), opts),
    [hit.title, hit.type, opts],
  )
  const snippet = useMemo(() => buildSnippet(hit.text, opts, 160).segments, [hit.text, opts])
  const sourceTitle = useMemo(() => (hit.sourceTitle ? highlight(hit.sourceTitle, opts) : []), [hit.sourceTitle, opts])
  const ref = useRef<HTMLAnchorElement>(null)
  useEffect(() => {
    if (active) ref.current?.scrollIntoView({ block: 'nearest' })
  }, [active])

  const badge =
    hit.type === 'note' ? (
      <span className={styles.badge}>{NOTE_KIND_LABELS[hit.kind ?? 'free']}</span>
    ) : hit.type === 'source' ? (
      <span className={`${styles.badge} ${styles.badgeSource}`}>Kaynak</span>
    ) : (
      <span className={`${styles.badge} ${styles.badgePdf}`}>PDF</span>
    )
  const page = pageLabel(hit)
  // For PDF hits the "title" is the source title; don't repeat it in the meta line.
  const showSourceMeta = hit.type === 'note' && hit.sourceTitle

  return (
    <li>
      <Link
        ref={ref}
        id={id}
        to={hit.link}
        className={`${styles.row} ${active ? styles.rowActive : ''}`}
        aria-current={active ? 'true' : undefined}
      >
        <div className={styles.head}>
          {badge}
          <span className={styles.title}>
            <Marked segments={title} />
          </span>
          {hit.type === 'pdf' && page && <span className={styles.meta}>{page}</span>}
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
              <span key={t} className={styles.tag}>
                {t}
              </span>
            ))}
          </div>
        )}
      </Link>
    </li>
  )
}

export function SearchPage() {
  const index = getSearchIndex()
  const navigate = useNavigate()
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
  const inputRef = useRef<HTMLInputElement>(null)

  const sources = useSources()
  const tags = useAllTags()
  const collections = useCollections()

  // Build the index on first use and make sure it is consistent.
  useEffect(() => {
    void index.start().then(() => index.reconcile())
  }, [index])

  // Autofocus on arrival, and Ctrl/Cmd+K while already here.
  useEffect(() => {
    inputRef.current?.focus()
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        inputRef.current?.focus()
        inputRef.current?.select()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  // Debounce typing (~150ms) and mirror the query to the URL (replace: no history spam).
  useEffect(() => {
    const t = setTimeout(() => {
      setDebounced(input)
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

  const response = useMemo(
    () => {
      void version // re-run when the index content changes
      return index.search({ query: debounced, kind, sourceId, tag, collectionId, sort })
    },
    [index, version, debounced, kind, sourceId, tag, collectionId, sort],
  )

  const byType = useMemo(() => {
    const m: Record<HitType, SearchHit[]> = { note: [], source: [], pdf: [] }
    for (const h of response.hits) m[h.type].push(h)
    return m
  }, [response])

  // Visible groups, in display order.
  const groups = useMemo(() => {
    const types = tab === 'all' ? TYPES : [tab]
    return types
      .filter((t) => byType[t].length > 0)
      .map((t) => ({
        type: t,
        total: byType[t].length,
        hits: byType[t].slice(0, tab === 'all' ? GROUP_PREVIEW : limit),
      }))
  }, [byType, tab, limit])
  const flat = useMemo(() => groups.flatMap((g) => g.hits), [groups])
  const activeIdx = Math.min(active, Math.max(0, flat.length - 1))

  // Reset selection/paging whenever the result set definition changes (derived during render).
  const resetKey = [debounced, kind, sourceId, tag, collectionId, sort, tab].join('')
  const [prevKey, setPrevKey] = useState(resetKey)
  if (prevKey !== resetKey) {
    setPrevKey(resetKey)
    setActive(0)
    setLimit(PAGE_SIZE)
  }

  const onKeyDown = (e: ReactKeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setActive(Math.min(flat.length - 1, activeIdx + 1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setActive(Math.max(0, activeIdx - 1))
    } else if (e.key === 'Enter') {
      const hit = flat[activeIdx]
      if (hit) {
        e.preventDefault()
        navigate(hit.link)
      }
    } else if (e.key === 'Escape' && input) {
      setInput('')
    }
  }

  const hasFilter = !!(kind || sourceId || tag || collectionId)
  const total = response.hits.length
  const typeCounts: Record<Tab, number> = {
    all: total,
    note: byType.note.length,
    source: byType.source.length,
    pdf: byType.pdf.length,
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

  const sortedSources = useMemo(
    () => [...(sources ?? [])].sort((a, b) => a.title.localeCompare(b.title, 'tr')),
    [sources],
  )
  const building = index.getStatus() === 'building'
  const offset = new Map<string, number>()
  {
    let n = 0
    for (const g of groups) for (const h of g.hits) offset.set(h.key, n++)
  }

  return (
    <div>
      <div className={styles.searchBox}>
        <div className="page-header" style={{ marginBottom: 'var(--space-3)' }}>
          <h1>Ara</h1>
          {building && <span className={styles.building}>Dizin hazırlanıyor…</span>}
        </div>
        <input
          ref={inputRef}
          className={styles.input}
          type="search"
          autoFocus
          autoComplete="off"
          spellCheck={false}
          role="combobox"
          aria-expanded={flat.length > 0}
          aria-controls="search-results"
          aria-activedescendant={flat.length > 0 ? `res-${activeIdx}` : undefined}
          aria-label="Ara"
          placeholder="Not, kaynak veya PDF içinde ara…  (“tam ifade” için tırnak kullan)"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={onKeyDown}
        />

        <div className={styles.tabs} role="tablist" aria-label="Sonuç türü">
          {(['all', ...TYPES] as Tab[]).map((t) => (
            <button
              key={t}
              type="button"
              role="tab"
              aria-selected={tab === t}
              className={`chip ${styles.tab} ${tab === t ? 'chip-active' : ''}`}
              onClick={() => setParam('t', t === 'all' ? '' : t)}
            >
              {TAB_LABELS[t]} <span className={styles.count}>{typeCounts[t]}</span>
            </button>
          ))}
        </div>

        <div className={styles.filters}>
          <select
            className="select"
            aria-label="Not türü"
            value={kind}
            onChange={(e) => setParam('k', e.target.value)}
          >
            <option value="">Tüm not türleri</option>
            {NOTE_KINDS.map((k) => (
              <option key={k} value={k}>
                {NOTE_KIND_LABELS[k]}
              </option>
            ))}
          </select>
          <select
            className="select"
            aria-label="Kaynak"
            value={sourceId}
            onChange={(e) => setParam('s', e.target.value)}
          >
            <option value="">Tüm kaynaklar</option>
            {sortedSources.map((s) => (
              <option key={s.id} value={s.id}>
                {s.title}
              </option>
            ))}
          </select>
          <select className="select" aria-label="Etiket" value={tag} onChange={(e) => setParam('g', e.target.value)}>
            <option value="">Tüm etiketler</option>
            {(tags ?? []).map((t) => (
              <option key={t.tag} value={t.tag}>
                #{t.tag} ({t.count})
              </option>
            ))}
          </select>
          <select
            className="select"
            aria-label="Koleksiyon"
            value={collectionId}
            onChange={(e) => setParam('c', e.target.value)}
          >
            <option value="">Tüm koleksiyonlar</option>
            {(collections ?? []).map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <select
            className="select"
            aria-label="Sıralama"
            value={sort}
            onChange={(e) => setParam('o', e.target.value === 'newest' ? 'newest' : '')}
          >
            <option value="relevance">En alakalı</option>
            <option value="newest">En yeni</option>
          </select>
          {hasFilter && (
            <button type="button" className="btn btn-sm" onClick={clearFilters}>
              Filtreleri temizle
            </button>
          )}
        </div>
      </div>

      <div className={styles.summary} aria-live="polite">
        <span>
          {response.isBrowse
            ? hasFilter
              ? `Filtrelere uyan ${total} kayıt (en yeni önce)`
              : 'Son notlar'
            : `${total} sonuç`}
        </span>
        {response.hits.length > 0 && <span>↑↓ ile gez, Enter ile aç</span>}
      </div>

      {flat.length === 0 ? (
        <div className="empty">
          {response.isBrowse && !hasFilter ? (
            <p>Henüz not yok. Bir not oluşturduğunda burada görünür.</p>
          ) : (
            <>
              <p>
                <strong>Sonuç bulunamadı</strong>
              </p>
              <ul className={styles.tips}>
                <li>Yazımı kontrol et; Türkçe karakterler (ı, ş, ğ…) fark etmez.</li>
                <li>Daha az ya da daha genel kelime dene.</li>
                <li>Tam ifade aramak için tırnak kullan: “saf akıl”.</li>
                {hasFilter && <li>Filtreleri temizlemeyi dene.</li>}
                {tab !== 'all' && <li>“Tümü” sekmesine geç.</li>}
              </ul>
            </>
          )}
        </div>
      ) : (
        <div id="search-results" role="listbox">
          {groups.map((g) => (
            <section key={g.type}>
              {tab === 'all' && (
                <h2 className={styles.groupTitle}>
                  <span>
                    {TAB_LABELS[g.type]} <span className={styles.count}>({g.total})</span>
                  </span>
                  {g.total > g.hits.length && (
                    <button type="button" className="btn btn-sm" onClick={() => setParam('t', g.type)}>
                      Tümünü göster
                    </button>
                  )}
                </h2>
              )}
              <ul className={styles.list}>
                {g.hits.map((h) => {
                  const i = offset.get(h.key) ?? 0
                  return <ResultRow key={h.key} hit={h} id={`res-${i}`} active={i === activeIdx} />
                })}
              </ul>
              {tab !== 'all' && g.total > g.hits.length && (
                <button type="button" className={`btn ${styles.more}`} onClick={() => setLimit(limit + PAGE_SIZE)}>
                  Daha fazla göster ({g.total - g.hits.length})
                </button>
              )}
            </section>
          ))}
        </div>
      )}
    </div>
  )
}
