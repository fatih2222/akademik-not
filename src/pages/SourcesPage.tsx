import { useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { BookshelfView } from '../components/library/BookshelfView'
import { SourceFormDialog } from '../components/library/SourceFormDialog'
import { SourceListView } from '../components/library/SourceListView'
import { DEFAULT_FILTER, filterSources, tabCounts, type StatusTab } from '../components/library/libraryFilters'
import { useNoteCounts } from '../components/library/useNoteCounts'
import { usePdfUpload } from '../components/library/usePdfUpload'
import { usePersistentState } from '../components/library/usePersistentState'
import {
  Button,
  EmptyState,
  FilterIcon,
  Grid,
  Input,
  LibraryIcon,
  Page,
  PageHeader,
  PlusIcon,
  SearchIcon,
  SegmentedControl,
  Select,
  Skeleton,
  Tabs,
  UploadIcon,
  type TabItem,
} from '../components/ui'
import {
  SOURCE_TYPES,
  SOURCE_TYPE_LABELS,
  useAllTags,
  useCollections,
  useLibraryStats,
  useSourcesFiltered,
  type SourceSort,
  type SourceType,
} from '../data'
import styles from './SourcesPage.module.css'

type ViewMode = 'shelf' | 'list'

interface StoredFilter {
  tab: StatusTab
  type: SourceType | 'all'
  collectionId: string
  tag: string
}

const NO_FILTER: StoredFilter = { tab: DEFAULT_FILTER.tab, type: 'all', collectionId: '', tag: '' }

const TABS: Array<{ id: StatusTab; label: string }> = [
  { id: 'all', label: 'Tümü' },
  { id: 'reading', label: 'Okunuyor' },
  { id: 'to-read', label: 'Okunacak' },
  { id: 'finished', label: 'Bitti' },
  { id: 'abandoned', label: 'Yarım bırakıldı' },
  { id: 'favorites', label: 'Favoriler' },
]
const TAB_IDS = TABS.map((t) => t.id)

const SORTS: Array<{ value: SourceSort; label: string }> = [
  { value: 'updated', label: 'Son güncellenen' },
  { value: 'title', label: 'Başlık' },
  { value: 'author', label: 'Yazar' },
  { value: 'added', label: 'Eklenme tarihi' },
  { value: 'year', label: 'Yayın yılı' },
]

const isView = (v: unknown): v is ViewMode => v === 'shelf' || v === 'list'
const isSort = (v: unknown): v is SourceSort => SORTS.some((s) => s.value === v)
const isStoredFilter = (v: unknown): v is StoredFilter => {
  if (!v || typeof v !== 'object') return false
  const f = v as Record<string, unknown>
  return (
    TAB_IDS.includes(f.tab as StatusTab) &&
    (f.type === 'all' || SOURCE_TYPES.includes(f.type as SourceType)) &&
    typeof f.collectionId === 'string' &&
    typeof f.tag === 'string'
  )
}

export function SourcesPage() {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const [view, setView] = usePersistentState<ViewMode>('akademik-not:library-view', 'shelf', 'local', isView)
  const [sort, setSort] = usePersistentState<SourceSort>('akademik-not:library-sort', 'updated', 'local', isSort)
  const [filter, setFilter] = usePersistentState<StoredFilter>('akademik-not:library-filter', NO_FILTER, 'session', isStoredFilter)
  const [query, setQuery] = useState('')
  const panelFilters = [filter.type !== 'all', !!filter.collectionId, !!filter.tag].filter(Boolean).length
  const [filtersOpen, setFiltersOpen] = useState(panelFilters > 0)
  const [dialog, setDialog] = useState<null | 'add'>(searchParams.has('add') ? 'add' : null)
  const fileRef = useRef<HTMLInputElement>(null)

  const stats = useLibraryStats()
  const collections = useCollections()
  const tags = useAllTags()
  const noteCounts = useNoteCounts()
  const all = useSourcesFiltered({
    sort,
    collectionId: filter.collectionId || undefined,
    tag: filter.tag || undefined,
  })
  const { busy, upload } = usePdfUpload({ onSingleAdded: (id) => navigate(`/sources/${id}`) })

  const base = { type: filter.type, query }
  const counts = all ? tabCounts(all, base) : undefined
  const shown = all ? filterSources(all, { ...base, tab: filter.tab }) : undefined

  const isFiltered =
    filter.tab !== 'all' || filter.type !== 'all' || !!filter.collectionId || !!filter.tag || query.trim() !== ''
  const libraryEmpty = stats !== undefined && stats.sources === 0

  // Empty status tabs are hidden ("Tümü" and the active tab always stay).
  const tabItems: TabItem[] = TABS.filter((t) => t.id === 'all' || t.id === filter.tab || !counts || counts[t.id] > 0).map((t) => ({
    id: t.id,
    label: t.label,
    count: counts?.[t.id],
  }))

  const subtitle = stats
    ? stats.sources === 0
      ? 'Kitaplığınız henüz boş.'
      : [
          `${stats.sources} kaynak`,
          stats.byStatus.reading > 0 && `${stats.byStatus.reading} okunuyor`,
          stats.byStatus.finished > 0 && `${stats.byStatus.finished} bitti`,
        ]
          .filter(Boolean)
          .join(' · ')
    : undefined

  function clearFilters() {
    setFilter(NO_FILTER)
    setQuery('')
  }

  const actions = (
    <>
      <Button variant="primary" icon={<PlusIcon size={18} />} onClick={() => setDialog('add')}>
        Kitap ekle
      </Button>
      <Button icon={<UploadIcon size={18} />} loading={busy} onClick={() => fileRef.current?.click()}>
        PDF yükle
      </Button>
    </>
  )

  return (
    <Page width="wide">
      <PageHeader title="Kitaplık" subtitle={subtitle} actions={actions} />
      <input
        ref={fileRef}
        type="file"
        accept=".pdf,application/pdf"
        multiple
        hidden
        onChange={(e) => {
          const files = Array.from(e.target.files ?? [])
          e.target.value = ''
          void upload(files)
        }}
      />

      {libraryEmpty ? (
        <EmptyState
          icon={LibraryIcon}
          title="Kitaplığınız henüz boş"
          text="İlk kaynağınızı ekleyin: kitabı ISBN numarasından otomatik doldurabilir, bir PDF yükleyebilir veya bilgileri elle girebilirsiniz."
          action={<div className={styles.emptyActions}>{actions}</div>}
        />
      ) : (
        <>
          <Tabs
            aria-label="Okuma durumu"
            tabs={tabItems}
            value={filter.tab}
            onChange={(id) => setFilter({ ...filter, tab: id as StatusTab })}
            className={styles.tabs}
          />

          <div className={styles.controls}>
            <Input
              className={styles.search}
              type="search"
              aria-label="Kitaplıkta ara"
              placeholder="Başlık veya yazar ara…"
              leading={<SearchIcon size={16} aria-hidden="true" />}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <Button
              variant={filtersOpen || panelFilters > 0 ? 'soft' : 'secondary'}
              icon={<FilterIcon size={18} />}
              aria-expanded={filtersOpen}
              onClick={() => setFiltersOpen((o) => !o)}
            >
              Süz{panelFilters > 0 ? ` · ${panelFilters}` : ''}
            </Button>
            <SegmentedControl<ViewMode>
              aria-label="Görünüm"
              value={view}
              onChange={setView}
              options={[
                { value: 'shelf', label: 'Raf' },
                { value: 'list', label: 'Liste' },
              ]}
            />
          </div>
          {filtersOpen && (
          <div className={styles.filterPanel}>
            <Select
              aria-label="Tür"
              className={styles.select}
              value={filter.type}
              onChange={(e) => setFilter({ ...filter, type: e.target.value as SourceType | 'all' })}
            >
              <option value="all">Tüm türler</option>
              {SOURCE_TYPES.map((t) => (
                <option key={t} value={t}>
                  {SOURCE_TYPE_LABELS[t]}
                </option>
              ))}
            </Select>
            <Select
              aria-label="Raf"
              className={styles.select}
              value={filter.collectionId}
              onChange={(e) => setFilter({ ...filter, collectionId: e.target.value })}
            >
              <option value="">Tüm raflar</option>
              {(collections ?? []).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>
            <Select
              aria-label="Etiket"
              className={styles.select}
              value={filter.tag}
              onChange={(e) => setFilter({ ...filter, tag: e.target.value })}
            >
              <option value="">Tüm etiketler</option>
              {(tags ?? []).map((t) => (
                <option key={t.tag} value={t.tag}>
                  #{t.tag}
                </option>
              ))}
            </Select>
            <Select aria-label="Sıralama" className={styles.select} value={sort} onChange={(e) => setSort(e.target.value as SourceSort)}>
              {SORTS.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </Select>
          </div>
          )}

          <div className={styles.result} role="status">
            {shown && isFiltered && (
              <span>
                {shown.length} kaynak gösteriliyor
                {isFiltered && (
                  <>
                    {' · '}
                    <button type="button" className={styles.linkButton} onClick={clearFilters}>
                      Filtreleri temizle
                    </button>
                  </>
                )}
              </span>
            )}
          </div>

          {shown === undefined ? (
            <Grid minItemWidth={168} gap="md">
              {Array.from({ length: 6 }, (_, i) => (
                <Skeleton key={i} height={240} />
              ))}
            </Grid>
          ) : shown.length === 0 ? (
            <EmptyState
              icon={LibraryIcon}
              title="Eşleşen kaynak bulunamadı"
              text="Seçtiğiniz filtrelere uyan bir kaynak yok. Aramayı değiştirebilir veya filtreleri temizleyebilirsiniz."
              action={
                <Button variant="primary" onClick={clearFilters}>
                  Filtreleri temizle
                </Button>
              }
            />
          ) : view === 'shelf' ? (
            <BookshelfView sources={shown} />
          ) : (
            <SourceListView sources={shown} noteCounts={noteCounts} />
          )}
        </>
      )}

      <SourceFormDialog
        key={dialog ?? 'closed'}
        open={dialog !== null}
                onClose={() => setDialog(null)}
        onSaved={(s) => navigate(`/sources/${s.id}`)}
      />
    </Page>
  )
}
