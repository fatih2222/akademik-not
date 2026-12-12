import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useNoteComposer } from '../components/compose'
import { BulkBar } from '../components/notes/BulkBar'
import { ShelfPickerDialog, TagPickerDialog } from '../components/notes/BulkDialogs'
import type { SourceRef } from '../components/notes/NoteGroupList'
import { NoteTree } from '../components/notes/NoteTree'
import { addNotesToCollection, addTagsToNotes, trashNotes, useNoteSummaries } from '../components/notes/noteData'
import { folderFromParams, folderParam, inFolder, summarizeFolders, visibleSelection, type FolderKey } from '../components/notes/noteFolders'
import { NOTE_SORT_LABELS, filterNotes, kindCounts, sortNotes, type NoteFilters, type NoteSort } from '../components/notes/noteListing'
import { SourceCover } from '../components/notes/SourceMini'
import { SelectIcon } from '../components/notes/icons'
import { sameTag } from '../components/notes/tags'
import { useTagGroups } from '../components/useCounts'
import {
  Button,
  ButtonLink,
  Chip,
  EmptyState,
  FileTextIcon,
  FilterIcon,
  Icon,
  Input,
  LibraryIcon,
  NotesIcon,
  Page,
  PageHeader,
  PinIcon,
  PlusIcon,
  SearchIcon,
  Select,
  Skeleton,
  cx,
  useToast,
  type LucideIcon,
} from '../components/ui'
import { NOTE_KINDS, NOTE_KIND_LABELS, restoreNote, useCollections, useSources, type NoteKind, type Source } from '../data'
import styles from './NotesPage.module.css'

const SORTS: NoteSort[] = ['updated', 'created', 'source']
const BOOK_SORT_LABELS: Record<NoteSort, string> = { ...NOTE_SORT_LABELS, source: 'Sayfa sırası' }

/** Lower-case + strip diacritics so "cagdas" finds "Çağdaş". */
function fold(text: string): string {
  return text
    .toLocaleLowerCase('tr')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/ı/g, 'i')
}

const sameFolder = (a: FolderKey, b: FolderKey) =>
  typeof a === 'string' || typeof b === 'string' ? a === b : a.sourceId === b.sourceId

/**
 * Notes as a file explorer: every book is a folder holding its notes. Wide screens show the folders
 * as a column on the left; narrow screens as a horizontal strip above the notes.
 */
export function NotesPage() {
  const composer = useNoteComposer()
  const toast = useToast()
  const [params, setParams] = useSearchParams()
  const notes = useNoteSummaries()
  const sources = useSources()
  const collections = useCollections()
  const tagGroups = useTagGroups()

  const folder = folderFromParams(params)
  const bookId = typeof folder === 'object' ? folder.sourceId : null
  const folderKey = folderParam(folder)
  const kind = params.get('tur') as NoteKind | null
  const shelfId = params.get('raf')
  const tag = params.get('etiket')
  const query = params.get('q') ?? ''
  const sortParam = params.get('sirala') as NoteSort | null
  // Inside a book, notes read best in page order; elsewhere newest first.
  const sort: NoteSort = sortParam && SORTS.includes(sortParam) ? sortParam : bookId ? 'source' : 'updated'
  const panelFilters = [shelfId, tag, sortParam].filter(Boolean).length
  const [filtersOpen, setFiltersOpen] = useState(panelFilters > 0)

  const update = useCallback(
    (patch: Record<string, string | null>) => {
      setParams(
        (prev) => {
          const next = new URLSearchParams(prev)
          for (const [k, v] of Object.entries(patch)) {
            if (v) next.set(k, v)
            else next.delete(k)
          }
          return next
        },
        { replace: true },
      )
    },
    [setParams],
  )
  const openFolder = (f: FolderKey) =>
    // Changing folder keeps the search but resets kind/sort (they belong to the old folder).
    update({ klasor: folderParam(f), kaynak: null, sabit: null, tur: null, sirala: null })

  const sourceMap = useMemo(() => new Map<string, Source>((sources ?? []).map((s) => [s.id, s])), [sources])
  const sourceRefs = sourceMap as ReadonlyMap<string, SourceRef>
  const known = useMemo(() => new Set(sourceMap.keys()), [sourceMap])
  const sourceTitles = useMemo(() => new Map([...sourceMap].map(([id, s]) => [id, s.title])), [sourceMap])
  const summary = useMemo(() => summarizeFolders(notes ?? [], known), [notes, known])
  const book = bookId ? sourceMap.get(bookId) : undefined

  const filters: NoteFilters = { kind: null, sourceId: null, collectionId: shelfId, tag, pinnedOnly: false }
  // Notes of the folder after search/shelf/tag (kind chips count these).
  const inScope = useMemo(() => {
    const base = filterNotes(notes ?? [], filters).filter((n) => inFolder(n, folder, known))
    const words = fold(query).split(/\s+/).filter(Boolean)
    if (words.length === 0) return base
    return base.filter((n) => {
      const hay = fold(`${n.title} ${n.plainText} ${n.tags.join(' ')} ${n.sourceId ? (sourceTitles.get(n.sourceId) ?? '') : ''}`)
      return words.every((w) => hay.includes(w))
    })
  }, [notes, shelfId, tag, query, folderKey, known, sourceTitles]) // eslint-disable-line react-hooks/exhaustive-deps
  const counts = useMemo(() => kindCounts(inScope), [inScope])
  const activeKind = kind && NOTE_KINDS.includes(kind) ? kind : null
  const visible = useMemo(
    () => sortNotes(activeKind ? inScope.filter((n) => n.kind === activeKind) : inScope, sort, sourceTitles, { pinnedFirst: true }),
    [inScope, activeKind, sort, sourceTitles],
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
  // Only notes on screen count: a folder/search/filter change must never leave hidden notes selected.
  const ids = useMemo(() => visibleSelection(visible, selected), [visible, selected])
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

  const addNote = () =>
    composer.open({
      sourceId: bookId ?? undefined,
      collectionIds: shelfId ? [shelfId] : undefined,
      kind: activeKind ?? undefined,
    })

  const folderTitle =
    folder === 'all' ? 'Tüm notlar' : folder === 'pinned' ? 'Sabitlenmiş' : folder === 'none' ? 'Kitapsız notlar' : (book?.title ?? 'Kitap')
  // Keep the chosen folder in view (the strip scrolls sideways on narrow screens).
  const foldersRef = useRef<HTMLElement>(null)
  useEffect(() => {
    foldersRef.current?.querySelector('[aria-current="true"]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [folderKey, summary.books.length])
  const listKey = [folderKey, activeKind, shelfId, tag, sort, query].join('|')
  const total = notes?.length ?? 0

  return (
    <Page width="wide" className={selectMode ? styles.withBar : undefined}>
      <PageHeader
        title="Notlar"
        subtitle={notes ? `${total} not · ${summary.books.length} kitap` : undefined}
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
            <Button variant="primary" icon={<PlusIcon size={18} />} onClick={addNote}>
              Not ekle
            </Button>
          </>
        }
      />

      {notes === undefined ? (
        <div className={styles.skeletons} role="status" aria-label="Yükleniyor">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} height={96} />
          ))}
        </div>
      ) : total === 0 ? (
        <EmptyState
          icon={NotesIcon}
          title="Henüz not yok"
          text="Bir kitaptan alıntı, bir düşünce ya da özet yazarak başlayın. Notlar kitaplarına göre burada klasörlenir."
          action={
            <Button variant="primary" icon={<PlusIcon size={18} />} onClick={() => composer.open()}>
              İlk notu oluştur
            </Button>
          }
        />
      ) : (
        <div className={styles.explorer}>
          <nav ref={foldersRef} className={styles.folders} aria-label="Klasörler">
            <FolderItem icon={NotesIcon} label="Tüm notlar" count={summary.all} active={folder === 'all'} onClick={() => openFolder('all')} />
            {summary.pinned > 0 && (
              <FolderItem icon={PinIcon} label="Sabitlenmiş" count={summary.pinned} active={folder === 'pinned'} onClick={() => openFolder('pinned')} />
            )}
            {summary.none > 0 && (
              <FolderItem icon={FileTextIcon} label="Kitapsız notlar" count={summary.none} active={folder === 'none'} onClick={() => openFolder('none')} />
            )}
            {summary.books.length > 0 && <div className={styles.folderHeading}>Kitaplar</div>}
            {summary.books.map((b) => {
              const s = sourceMap.get(b.sourceId)
              if (!s) return null
              const f = { sourceId: b.sourceId }
              return (
                <button
                  key={b.sourceId}
                  type="button"
                  className={cx(styles.folder, styles.bookFolder, sameFolder(folder, f) && styles.folderActive)}
                  aria-current={sameFolder(folder, f) ? 'true' : undefined}
                  onClick={() => openFolder(f)}
                >
                  <SourceCover source={s} size={26} decorative />
                  <span className={styles.folderText}>
                    <span className={styles.folderLabel}>{s.title}</span>
                    {s.authors.length > 0 && <span className={styles.folderSub}>{s.authors.join(', ')}</span>}
                  </span>
                  <span className={styles.folderCount}>{b.count}</span>
                </button>
              )
            })}
          </nav>

          <section className={styles.pane} aria-label={folderTitle}>
            {book ? (
              <div className={styles.bookHead}>
                <SourceCover source={book} size={44} decorative />
                <div className={styles.bookText}>
                  <h2 className={styles.bookTitle}>{book.title}</h2>
                  <span className={styles.bookSub}>
                    {[book.authors.join(', '), `${summary.books.find((b) => b.sourceId === book.id)?.count ?? 0} not`].filter(Boolean).join(' · ')}
                  </span>
                </div>
                <div className={styles.bookActions}>
                  <ButtonLink to={`/sources/${book.id}`} variant="ghost" size="sm" icon={<LibraryIcon size={16} />}>
                    Kitabı aç
                  </ButtonLink>
                  <Button variant="soft" size="sm" icon={<PlusIcon size={16} />} onClick={addNote}>
                    Bu kitaba not
                  </Button>
                </div>
              </div>
            ) : (
              <h2 className={styles.paneTitle}>{folderTitle}</h2>
            )}

            <div className={styles.toolbar}>
              <div className={styles.searchRow}>
                <div className={styles.searchBox}>
                  <SearchIcon size={18} className={styles.searchIcon} aria-hidden="true" />
                  <Input
                    type="search"
                    value={query}
                    onChange={(e) => update({ q: e.target.value || null })}
                    placeholder={book ? 'Bu kitabın notlarında ara…' : 'Notlarda ara…'}
                    aria-label="Notlarda ara"
                    className={styles.searchInput}
                  />
                </div>
                <Button
                  variant={filtersOpen || panelFilters > 0 ? 'soft' : 'secondary'}
                  icon={<FilterIcon size={18} />}
                  aria-expanded={filtersOpen}
                  onClick={() => setFiltersOpen((o) => !o)}
                >
                  Sırala ve süz{panelFilters > 0 ? ` · ${panelFilters}` : ''}
                </Button>
              </div>
              {filtersOpen && (
                <div className={styles.selects}>
                  <label className={styles.sel}>
                    <span>Sıralama</span>
                    <Select value={sort} onChange={(e) => update({ sirala: e.target.value })}>
                      {SORTS.map((s) => (
                        <option key={s} value={s}>
                          {(bookId ? BOOK_SORT_LABELS : NOTE_SORT_LABELS)[s]}
                        </option>
                      ))}
                    </Select>
                  </label>
                  <label className={styles.sel}>
                    <span>Raf</span>
                    <Select value={shelfId ?? ''} onChange={(e) => update({ raf: e.target.value || null })}>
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
                    <Select value={tag ?? ''} onChange={(e) => update({ etiket: e.target.value || null })}>
                      <option value="">Tümü</option>
                      {tag && !(tagGroups ?? []).some((g) => sameTag(g.tag, tag)) && <option value={tag}>{tag}</option>}
                      {(tagGroups ?? []).map((g) => (
                        <option key={g.tag} value={g.tag}>
                          {g.tag} ({g.count})
                        </option>
                      ))}
                    </Select>
                  </label>
                  {panelFilters > 0 && (
                    <Button variant="ghost" onClick={() => update({ raf: null, etiket: null, sirala: null })}>
                      Temizle
                    </Button>
                  )}
                </div>
              )}
              {inScope.length > 0 && (
                <div className={styles.kinds} role="group" aria-label="Not türü">
                  <Chip selected={!activeKind} onClick={() => update({ tur: null })}>
                    Tümü · {counts.all}
                  </Chip>
                  {NOTE_KINDS.filter((k) => counts[k] > 0).map((k) => (
                    <Chip key={k} selected={activeKind === k} onClick={() => update({ tur: activeKind === k ? null : k })}>
                      {NOTE_KIND_LABELS[k]} · {counts[k]}
                    </Chip>
                  ))}
                </div>
              )}
            </div>

            {visible.length === 0 ? (
              <EmptyState
                icon={NotesIcon}
                title={query || shelfId || tag || activeKind ? 'Bu ölçütlere uyan not yok' : 'Bu klasörde not yok'}
                text={query || shelfId || tag || activeKind ? 'Aramayı ya da süzgeçleri değiştirerek tekrar deneyin.' : undefined}
                compact
                action={
                  query || shelfId || tag || activeKind ? (
                    <Button variant="secondary" onClick={() => update({ q: null, raf: null, etiket: null, tur: null })}>
                      Temizle
                    </Button>
                  ) : undefined
                }
              />
            ) : (
              <NoteTree
                key={listKey}
                notes={visible}
                sources={sourceRefs}
                hideSource={!!book}
                selectMode={selectMode}
                selectedIds={selected}
                onToggle={toggle}
              />
            )}
            {folder === 'none' && (
              <p className={styles.hint}>
                Kitaba bağlı olmayan notlar ve sayfalar. Sayfaları iç içe düzenlemek için kenar çubuğundaki <Link to="/">Sayfalar</Link> ağacını kullanın.
              </p>
            )}
          </section>
        </div>
      )}

      {selectMode && (
        <BulkBar
          count={ids.length}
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
        count={ids.length}
        onClose={() => setShelfDialog(false)}
        onPick={async (cid, withSubnotes) => {
          const total = await addNotesToCollection(ids, cid, { withSubnotes })
          setShelfDialog(false)
          toast.success(`${total} not rafa eklendi.`)
          exitSelect()
        }}
      />
      <TagPickerDialog
        open={tagDialog}
        count={ids.length}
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

function FolderItem({ icon, label, count, active, onClick }: { icon: LucideIcon; label: string; count: number; active: boolean; onClick: () => void }) {
  return (
    <button type="button" className={cx(styles.folder, active && styles.folderActive)} aria-current={active ? 'true' : undefined} onClick={onClick}>
      <span className={styles.folderIcon}>
        <Icon icon={icon} size={17} />
      </span>
      <span className={styles.folderText}>
        <span className={styles.folderLabel}>{label}</span>
      </span>
      <span className={styles.folderCount}>{count}</span>
    </button>
  )
}
