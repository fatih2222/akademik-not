import { useState } from 'react'
import { Link } from 'react-router-dom'
import { NOTE_KINDS, NOTE_KIND_LABELS, useCollections, type NoteKind } from '../../data'
import { TagInput } from '../TagInput'
import { Chip, Select, cx } from '../ui'
import { PageRangeInput } from './PageRangeInput'
import { SourcePicker } from './SourcePicker'
import styles from './NoteMetaPanel.module.css'

interface Props {
  idPrefix: string
  kind: NoteKind
  onKind: (kind: NoteKind) => void
  sourceId: string | null
  onSource: (id: string | null) => void
  pageStart: string
  pageEnd: string
  onPages: (start: number | undefined, end: number | undefined, error: string | null) => void
  tags: string[]
  onTags: (tags: string[]) => void
  collectionIds: string[]
  onCollections: (ids: string[]) => void
}

interface SummaryProps {
  sourceTitle?: string
  sourceId: string | null
  pageStart: string
  pageEnd: string
  /** Set while the page field holds invalid text: the line then says so instead of showing the old value. */
  pageError?: boolean
  tags: string[]
  collectionIds: string[]
  open: boolean
  onToggle: () => void
  /** Page range edited in place (same parsing as the panel's field). */
  onPages: (start: number | undefined, end: number | undefined, error: string | null) => void
  controlsId: string
}

function toNum(s: string): number | undefined {
  return s ? Number.parseInt(s, 10) : undefined
}

/**
 * One quiet properties line under the title ("Kitap · s. 42 · Raf · #etiket"). Book, shelves and tags open the
 * info panel; the page range is edited in place.
 */
export function NoteMetaSummary(p: SummaryProps) {
  const shelves = useCollections()
  const [editingPages, setEditingPages] = useState(false)
  const pages = [p.pageStart, p.pageEnd].filter(Boolean).join('–')
  const shelfNames = (shelves ?? []).filter((c) => p.collectionIds.includes(c.id)).map((c) => c.name)
  const chip = (label: string, empty: boolean, onClick: () => void, panel = true) => (
    <button
      type="button"
      className={cx(styles.prop, empty && styles.propEmpty)}
      {...(panel ? { 'aria-controls': p.controlsId, 'aria-expanded': p.open } : {})}
      onClick={onClick}
    >
      {label}
    </button>
  )
  const togglePanel = () => {
    setEditingPages(false)
    p.onToggle()
  }
  return (
    <div className={styles.props} role="group" aria-label="Not özellikleri">
      {chip(p.sourceId ? (p.sourceTitle ?? 'Kaynak') : 'Kaynak ekle', !p.sourceId, togglePanel)}
      {p.sourceId &&
        (editingPages ? (
          <span className={styles.pagesEdit}>
            <PageRangeInput hideLabel start={toNum(p.pageStart)} end={toNum(p.pageEnd)} onChange={p.onPages} />
            <button type="button" className={styles.prop} onClick={() => setEditingPages(false)}>
              Tamam
            </button>
          </span>
        ) : (
          chip(p.pageError ? 'Sayfa hatalı' : pages ? `s. ${pages}` : 'Sayfa ekle', !pages && !p.pageError, () => setEditingPages(true), false)
        ))}
      {chip(shelfNames.length ? shelfNames.join(', ') : 'Raf ekle', shelfNames.length === 0, togglePanel)}
      {chip(p.tags.length ? p.tags.map((t) => `#${t}`).join(' ') : 'Etiket ekle', p.tags.length === 0, togglePanel)}
    </div>
  )
}

/** Note metadata side panel; the page renders it only while open. */
export function NoteMetaPanel(p: Props) {
  const collections = useCollections()
  const bodyId = `${p.idPrefix}-meta`

  function toggleShelf(id: string) {
    p.onCollections(p.collectionIds.includes(id) ? p.collectionIds.filter((c) => c !== id) : [...p.collectionIds, id])
  }

  return (
    <aside id={bodyId} className={styles.panel} aria-label="Not bilgileri">
      <div className={styles.body}>
        <div className={styles.field}>
          <label className={styles.label} htmlFor={`${p.idPrefix}-kind`}>
            Tür
          </label>
          <Select id={`${p.idPrefix}-kind`} value={p.kind} onChange={(e) => p.onKind(e.target.value as NoteKind)}>
            {NOTE_KINDS.map((k) => (
              <option key={k} value={k}>
                {NOTE_KIND_LABELS[k]}
              </option>
            ))}
          </Select>
        </div>

        <div className={styles.field}>
          <span className={styles.label}>Kaynak</span>
          <SourcePicker value={p.sourceId} onChange={p.onSource} />
        </div>

        <div className={styles.field}>
          <PageRangeInput start={toNum(p.pageStart)} end={toNum(p.pageEnd)} onChange={p.onPages} />
        </div>

        <div className={styles.field}>
          <span className={styles.label}>Etiketler</span>
          <TagInput value={p.tags} onChange={p.onTags} aria-label="Etiket ekle" />
        </div>

        <div className={styles.field}>
          <span className={styles.label}>Raflar</span>
          {collections === undefined ? null : collections.length === 0 ? (
            <p className={styles.hint}>
              Henüz raf yok. <Link to="/collections">Raf oluşturun</Link>
            </p>
          ) : (
            <div className={styles.shelves}>
              {collections.map((c) => (
                <Chip
                  key={c.id}
                  color={c.color}
                  selected={p.collectionIds.includes(c.id)}
                  onClick={() => toggleShelf(c.id)}
                >
                  {c.name}
                </Chip>
              ))}
            </div>
          )}
        </div>
      </div>
    </aside>
  )
}
