import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { copyText } from '../../components/library/clipboard'
import {
  Button,
  Chip,
  CopyIcon,
  DownloadIcon,
  DropdownMenu,
  EmptyState,
  Input,
  NotesIcon,
  SearchIcon,
  Section,
  Skeleton,
  useToast,
} from '../../components/ui'
import { colorMeaning } from '../pdf/colors'
import { filterHighlights, groupByPage, highlightsToMarkdown, presentColors } from './highlightItems'
import { useBookHighlights } from './useBookHighlights'
import styles from './BookHighlights.module.css'

export interface BookHighlightsProps {
  sourceId: string
  pdfFileId: string
  title: string
}

/** Every highlight of a book's PDF on one page, grouped by page. */
export function BookHighlights({ sourceId, pdfFileId, title }: BookHighlightsProps) {
  const items = useBookHighlights(sourceId)
  const toast = useToast()
  const [colors, setColors] = useState<string[]>([])
  const [query, setQuery] = useState('')

  const present = useMemo(() => presentColors(items ?? []), [items])
  const active = useMemo(() => colors.filter((c) => present.some((p) => p.toLowerCase() === c)), [colors, present])
  const visible = useMemo(() => filterHighlights(items ?? [], { colors: active, query }), [items, active, query])
  const groups = useMemo(() => groupByPage(visible), [visible])
  const total = items?.length ?? 0

  const toggleColor = (c: string) => {
    const k = c.toLowerCase()
    setColors((prev) => (prev.includes(k) ? prev.filter((x) => x !== k) : [...prev, k]))
  }

  async function copyAll() {
    const md = highlightsToMarkdown(visible, title)
    if (await copyText(md)) toast.success('Vurgular Markdown olarak panoya kopyalandı.')
    else toast.error('Panoya kopyalanamadı.')
  }

  return (
    <Section
      title={`Vurgular${items ? ` (${total})` : ''}`}
      actions={
        total > 0 ? (
          <DropdownMenu
            label="Dışa aktar"
            items={[{ label: 'Markdown olarak kopyala', icon: <CopyIcon size={16} />, onSelect: () => void copyAll() }]}
            trigger={({ toggle, id, ref }) => (
              <Button ref={ref} id={id} icon={<DownloadIcon size={16} />} aria-haspopup="menu" onClick={toggle}>
                Dışa aktar
              </Button>
            )}
          />
        ) : undefined
      }
    >
      {items === undefined ? (
        <div role="status" aria-label="Yükleniyor" className={styles.skeletons}>
          <Skeleton height={60} />
          <Skeleton height={60} />
        </div>
      ) : total === 0 ? (
        <EmptyState icon={NotesIcon} title="Bu kitapta henüz vurgu yok." compact />
      ) : (
        <>
          <div className={styles.tools}>
            <Input
              type="search"
              className={styles.search}
              aria-label="Vurgularda ara"
              placeholder="Vurgularda ara"
              value={query}
              leading={<SearchIcon size={16} />}
              onChange={(e) => setQuery(e.target.value)}
            />
            {present.length > 1 && (
              <div className={styles.chips} role="group" aria-label="Renk süzgeci">
                {present.map((c) => {
                  const meaning = colorMeaning(c)
                  return (
                    <Chip key={c} color={c} size="sm" selected={active.includes(c.toLowerCase())} onClick={() => toggleColor(c)}>
                      {meaning?.name ?? c}
                    </Chip>
                  )
                })}
              </div>
            )}
          </div>
          {groups.length === 0 ? (
            <p className={styles.none}>Süzgece uyan vurgu yok.</p>
          ) : (
            groups.map((g) => (
              <div key={g.page} className={styles.group} role="group" aria-label={`Sayfa ${g.page}`}>
                <h3 className={styles.gutter}>s. {g.page}</h3>
                <ul className={styles.list}>
                  {g.items.map((it) => (
                    <li key={it.id} className={styles.item} data-highlight-item>
                      <Link
                        to={`/pdf/${pdfFileId}?page=${it.page}`}
                        className={styles.main}
                        title={colorMeaning(it.color)?.label}
                      >
                        <span className={styles.dot} style={{ background: it.color }} aria-hidden="true" />
                        <span className={styles.body}>
                          <blockquote className={styles.quote}>{it.quote}</blockquote>
                          {it.remark && <span className={styles.remark}>{it.remark}</span>}
                        </span>
                      </Link>
                      <Link to={`/notes/${it.id}`} className={styles.open} aria-label="Notu aç">
                        <NotesIcon size={16} />
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            ))
          )}
        </>
      )}
    </Section>
  )
}
