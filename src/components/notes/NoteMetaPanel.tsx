import { Link } from 'react-router-dom'
import { NOTE_KINDS, NOTE_KIND_LABELS, useCollections, type NoteKind } from '../../data'
import { TagInput } from '../TagInput'
import { Chip, ChevronDownIcon, Input, Select, cx } from '../ui'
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
  startError?: string
  endError?: string
  onPages: (start: string, end: string) => void
  tags: string[]
  onTags: (tags: string[]) => void
  collectionIds: string[]
  onCollections: (ids: string[]) => void
}

interface SummaryProps {
  kind: NoteKind
  sourceTitle?: string
  sourceId: string | null
  pageStart: string
  pageEnd: string
  tags: string[]
  open: boolean
  onToggle: () => void
  controlsId: string
}

/** One compact clickable line under the title ("Alıntı · Kaynak · s. 42 · #etiket") that toggles the panel. */
export function NoteMetaSummary(p: SummaryProps) {
  const pages = [p.pageStart, p.pageEnd].filter(Boolean).join('–')
  const parts = [
    NOTE_KIND_LABELS[p.kind],
    p.sourceId ? (p.sourceTitle ?? 'Kaynak') : 'Kaynak ekle',
    pages ? `s. ${pages}` : 'Sayfa ekle',
    p.tags.length ? p.tags.map((t) => `#${t}`).join(' ') : 'Etiket ekle',
  ]
  return (
    <button type="button" className={styles.summaryLine} aria-expanded={p.open} aria-controls={p.controlsId} onClick={p.onToggle}>
      <span className={styles.summaryText}>{parts.join(' · ')}</span>
      <ChevronDownIcon size={16} className={cx(styles.chev, p.open && styles.chevOpen)} aria-hidden="true" />
    </button>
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
          <span className={styles.label}>Sayfa</span>
          <div className={styles.pages}>
            <Input
              inputMode="numeric"
              pattern="[0-9]*"
              aria-label="Başlangıç sayfası"
              placeholder="Başlangıç"
              value={p.pageStart}
              invalid={!!p.startError}
              onChange={(e) => p.onPages(e.target.value, p.pageEnd)}
            />
            <span aria-hidden="true">–</span>
            <Input
              inputMode="numeric"
              pattern="[0-9]*"
              aria-label="Bitiş sayfası"
              placeholder="Bitiş"
              value={p.pageEnd}
              invalid={!!p.endError}
              onChange={(e) => p.onPages(p.pageStart, e.target.value)}
            />
          </div>
          {(p.startError || p.endError) && (
            <p className={styles.error} role="alert">
              {p.startError ?? p.endError}
            </p>
          )}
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
