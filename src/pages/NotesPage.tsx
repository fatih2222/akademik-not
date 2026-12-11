import { useCallback, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useNoteComposer } from '../components/compose'
import { BulkBar } from '../components/notes/BulkBar'
import { ShelfPickerDialog, TagPickerDialog } from '../components/notes/BulkDialogs'
import { NoteGroupList, type SourceRef } from '../components/notes/NoteGroupList'
import {
  addNotesToCollection,
  addTagsToNotes,
  trashNotes,
  useNoteSummaries,
} from '../components/notes/noteData'
import {
  NOTE_GROUP_LABELS,
  NOTE_SORT_LABELS,
  filterNotes,
  kindCounts,
  sortNotes,
  type NoteFilters,
  type NoteGroupBy,
  type NoteSort,
} from '../components/notes/noteListing'
import { SelectIcon } from '../components/notes/icons'
import { sameTag } from '../components/notes/tags'
import { useTagGroups } from '../components/useCounts'
import {
  Button,
  Chip,
  EmptyState,
  FilterIcon,
  Input,
  SearchIcon,
  NotesIcon,
  Page,
  PageHeader,
  PlusIcon,
  Select,
  Skeleton,
  useToast,
} from '../components/ui'
import {
  NOTE_KINDS,
  NOTE_KIND_LABELS,
  restoreNote,
  useCollections,
  useSources,
  type NoteKind,
} from '../data'
import styles from './NotesPage.module.css'

const SORTS: NoteSort[] = ['updated', 'created', 'source']
const GROUPS: NoteGroupBy[] = ['none', 'source', 'kind', 'day']

/** Lower-case + strip diacritics so "cagdas" finds "Çağdaş". */
function fold(text: string): string {
  return text
    .toLocaleLowerCase('tr')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/ı/g, 'i')
}

function oneOf<T extends string>(value: string | null, allowed: readonly T[], fallback: T): T {
  return allowed.includes(value as T) ? (value as T) : fallback
}

export function NotesPage() {
  const composer = useNoteComposer()
  const toast = useToast()
  const [params, setParams] = useSearchParams()
  const notes = useNoteSummaries()
  const sources = useSources()
  const collections = useCollections()
  const tagGroups = useTagGroups()

  const kind = params.get('tur') as NoteKind | null
  const sourceId = params.get('kaynak')
  const shelfId = params.get('raf')
  const tag = params.get('etiket')
  const pinnedOnly = params.get('sabit') === '1'
  const sort = oneOf(params.get('sirala'), SORTS, 'updated')
  const groupBy = oneOf(params.get('grupla'), GROUPS, 'none')
  const query = params.get('q') ?? ''
  const panelFilters = [sourceId, shelfId, tag, params.get('sirala'), params.get('grupla')].filter(Boolean).length
  const [filtersOpen, setFiltersOpen] = useState(panelFilters > 0)

  const setParam = useCallback(
    (key: string, value: string | null) => {
      setParams(
        (prev) => {
          const next = new URLSearchParams(prev)
          if (value) next.set(key, value)
          else next.delete(key)
          return next
        },
        { replace: true },
      )
    },
    [setParams],
  )

  const sourceMap = useMemo(() => new Map<string, SourceRef>((sources ?? []).map((s) => [s.id, s])), [sources])
  const sourceTitles = useMemo(() => new Map([...sourceMap].map(([id, s]) => [id, s.title])), [sourceMap])

  const filters: NoteFilters = {
    kind: NOTE_KINDS.includes(kind as NoteKind) ? kind : null,
    sourceId,
    collectionId: shelfId,
    tag,
    pinnedOnly,
  }
  const hasFilters = !!(filters.kind || sourceId || shelfId || tag || pinnedOnly || query.trim())

  // Kind counts reflect the other filters (so the chips tell what a click would show).
  const withoutKind = useMemo(() => {
    const base = filterNotes(notes ?? [], { ...filters, kind: null })
    const words = fold(query).split(/\s+/).filter(Boolean)
    if (words.length === 0) return base
    return base.filter((n) => {
      const hay = fold(`${n.title} ${n.plainText} ${n.tags.join(' ')} ${n.sourceId ? (sourceTitles.get(n.sourceId) ?? '') : ''}`)
      return words.every((w) => hay.includes(w))
    })
  }, [notes, sourceId, shelfId, tag, pinnedOnly, query, sourceTitles]) // eslint-disable-line react-hooks/exhaustive-deps
  const counts = useMemo(() => kindCounts(withoutKind), [withoutKind])
  const visible = useMemo(
    () =>
      sortNotes(filters.kind ? withoutKind.filter((n) => n.kind === filters.kind) : withoutKind, sort, sourceTitles, {
        pinnedFirst: true,
      }),
    [withoutKind, filters.kind, sort, sourceTitles],
  )

  // ---- selection ----
  const [selectMode, setSelectMode] = useState(false)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [shelfDialog, setShelfDialog] = useState(false)
  const [tagDialog, setTagDialog] = useState(false)

  const toggle = useCallback((id: string) => {
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }, [])
  function exitSelect() {
    setSelectMode(false)
    setSelected(new Set())
  }
  const ids = [...selected]

  async function bulkTrash() {
    const done = await trashNotes(ids)
    exitSelect()
    if (done.length === 0) return
    toast.info(`${done.length} not çöp kutusuna taşındı.`, {
      action: {
        label: 'Geri al',
        onClick: () => void Promise.all(done.map((id) => restoreNote(id))).then(() => toast.success('Notlar geri yüklendi.')),
      },
    })
  }

  const groupKey = [filters.kind, sourceId, shelfId, tag, pinnedOnly, sort, groupBy, query].join('|')
  const total = notes?.length ?? 0

  return (
    <Page width="default" className={selectMode ? styles.withBar : undefined}>
      <PageHeader
        title="Tüm Notlar"
        subtitle={notes ? `${total} not${hasFilters ? ` · ${visible.length} gösteriliyor` : ''}` : undefined}
        actions={
          <>
            <Button
              variant={selectMode ? 'primary' : 'secondary'}
              icon={<SelectIcon size={18} />}
              aria-pressed={selectMode}
              onClick={() => (selectMode ? exitSelect() : setSelectMode(true))}
            >
              {selectMode ? 'Seçimi bitir' : 'Seç'}
            </Button>
            <Button
              variant="primary"
              icon={<PlusIcon size={18} />}
              onClick={() =>
                composer.open({
                  sourceId: sourceId && sourceId !== 'none' ? sourceId : undefined,
                  collectionIds: shelfId ? [shelfId] : undefined,
                  kind: filters.kind ?? undefined,
                })
              }
            >
              Not ekle
            </Button>
          </>
        }
      />

      {notes === undefined ? (
        <div className={styles.skeletons} role="status" aria-label="Yükleniyor">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} height={104} />
          ))}
        </div>
      ) : total === 0 ? (
        <EmptyState
          icon={NotesIcon}
          title="Henüz not yok"
          text="Bir kitaptan alıntı, bir düşünce ya da özet yazarak başlayın."
          action={
            <Button
              variant="primary"
              icon={<PlusIcon size={18} />}
              onClick={() => composer.open()}
            >
              İlk notu oluştur
            </Button>
          }
        />
      ) : (
        <>
          <div className={styles.toolbar}>
            <div className={styles.searchRow}>
              <div className={styles.searchBox}>
                <SearchIcon size={18} className={styles.searchIcon} aria-hidden="true" />
                <Input
                  type="search"
                  value={query}
                  onChange={(e) => setParam('q', e.target.value || null)}
                  placeholder="Notlarda süz…"
                  aria-label="Notlarda süz"
                  className={styles.searchInput}
                />
              </div>
              <Button
                variant={filtersOpen || panelFilters > 0 ? 'soft' : 'secondary'}
                icon={<FilterIcon size={18} />}
                aria-expanded={filtersOpen}
                onClick={() => setFiltersOpen((o) => !o)}
              >
                Filtreler{panelFilters > 0 ? ` · ${panelFilters}` : ''}
              </Button>
            </div>
            <div className={styles.kinds} role="group" aria-label="Not türü">
              <Chip selected={!filters.kind} onClick={() => setParam('tur', null)}>
                Tümü · {counts.all}
              </Chip>
              {NOTE_KINDS.map((k) => (
                <Chip key={k} selected={filters.kind === k} onClick={() => setParam('tur', filters.kind === k ? null : k)}>
                  {NOTE_KIND_LABELS[k]} · {counts[k]}
                </Chip>
              ))}
              <Chip selected={pinnedOnly} onClick={() => setParam('sabit', pinnedOnly ? null : '1')}>
                Sabitlenmiş
              </Chip>
            </div>

            {filtersOpen && (
            <div className={styles.selects}>
              <label className={styles.sel}>
                <span>Kaynak</span>
                <Select value={sourceId ?? ''} onChange={(e) => setParam('kaynak', e.target.value || null)}>
                  <option value="">Tümü</option>
                  <option value="none">Kaynaksız</option>
                  {(sources ?? []).map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.title}
                    </option>
                  ))}
                </Select>
              </label>
              <label className={styles.sel}>
                <span>Raf</span>
                <Select value={shelfId ?? ''} onChange={(e) => setParam('raf', e.target.value || null)}>
                  <option value="">Tümü</option>
                  {(collections ?? []).map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </Select>
              </label>
              <label className={styles.sel}>
                <span>Etiket</span>
                <Select value={tag ?? ''} onChange={(e) => setParam('etiket', e.target.value || null)}>
                  <option value="">Tümü</option>
                  {tag && !(tagGroups ?? []).some((g) => sameTag(g.tag, tag)) && <option value={tag}>{tag}</option>}
                  {(tagGroups ?? []).map((g) => (
                    <option key={g.tag} value={g.tag}>
                      {g.tag} ({g.count})
                    </option>
                  ))}
                </Select>
              </label>
              <label className={styles.sel}>
                <span>Sıralama</span>
                <Select value={sort} onChange={(e) => setParam('sirala', e.target.value === 'updated' ? null : e.target.value)}>
                  {SORTS.map((s) => (
                    <option key={s} value={s}>
                      {NOTE_SORT_LABELS[s]}
                    </option>
                  ))}
                </Select>
              </label>
              <label className={styles.sel}>
                <span>Gruplama</span>
                <Select value={groupBy} onChange={(e) => setParam('grupla', e.target.value === 'none' ? null : e.target.value)}>
                  {GROUPS.map((g) => (
                    <option key={g} value={g}>
                      {NOTE_GROUP_LABELS[g]}
                    </option>
                  ))}
                </Select>
              </label>
              {hasFilters && (
                <Button variant="ghost" onClick={() => setParams({}, { replace: true })}>
                  Filtreleri temizle
                </Button>
              )}
            </div>
            )}
          </div>

          {visible.length === 0 ? (
            <EmptyState
              icon={NotesIcon}
              title="Bu ölçütlere uyan not yok"
              text="Filtreleri değiştirerek ya da temizleyerek tekrar deneyin."
              action={
                <Button variant="secondary" onClick={() => setParams({}, { replace: true })}>
                  Filtreleri temizle
                </Button>
              }
            />
          ) : (
            <NoteGroupList
              key={groupKey}
              notes={visible}
              sources={sourceMap}
              groupBy={groupBy}
              dayField={sort === 'created' ? 'createdAt' : 'updatedAt'}
              selectMode={selectMode}
              selectedIds={selected}
              onToggle={toggle}
            />
          )}
        </>
      )}

      {selectMode && (
        <BulkBar
          count={selected.size}
          total={visible.length}
          onSelectAll={() => setSelected(new Set(visible.map((n) => n.id)))}
          onClear={() => setSelected(new Set())}
          onShelf={() => setShelfDialog(true)}
          onTag={() => setTagDialog(true)}
          onTrash={() => void bulkTrash()}
          onDone={exitSelect}
        />
      )}
      <ShelfPickerDialog
        open={shelfDialog}
        count={selected.size}
        onClose={() => setShelfDialog(false)}
        onPick={async (cid) => {
          await addNotesToCollection(ids, cid)
          setShelfDialog(false)
          toast.success(`${ids.length} not rafa eklendi.`)
          exitSelect()
        }}
      />
      <TagPickerDialog
        open={tagDialog}
        count={selected.size}
        onClose={() => setTagDialog(false)}
        onSubmit={async (tags) => {
          await addTagsToNotes(ids, tags)
          setTagDialog(false)
          toast.success(`${ids.length} nota etiket eklendi.`)
          exitSelect()
        }}
      />
    </Page>
  )
}
