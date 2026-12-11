import { useMemo, useState } from 'react'
import type { Source } from '../../data'
import {
  CITATION_STYLES,
  bibtexKey,
  formatCitation,
  toBibTeX,
  toRIS,
  type CitationStyle,
} from '../../features/citation'
import { Button, CopyIcon, DownloadIcon, DropdownMenu, Field, Select, useToast } from '../ui'
import { citationLang } from './format'
import { copyText, downloadText } from './clipboard'
import { slugify } from './text'
import { useCitationStyle } from './useCitationStyle'
import styles from './SourceDetail.module.css'

const FIELDS: [string, (s: Source) => string | number | undefined][] = [
  ['Yayınevi', (s) => s.publisher],
  ['Yıl', (s) => s.year],
  ['Baskı', (s) => s.edition],
  ['Şehir', (s) => s.city],
  ['Dil', (s) => s.language],
  ['ISBN', (s) => s.isbn],
  ['Çevirmen', (s) => s.translators?.join(', ')],
  ['Editör', (s) => s.editors?.join(', ')],
  ['Dergi', (s) => s.journal],
  ['Cilt', (s) => s.volume],
  ['Sayı', (s) => s.issue],
  ['Sayfalar', (s) => s.pages],
  ['DOI', (s) => s.doi],
  ['URL', (s) => s.url],
]

/** Collapsed-by-default bibliographic fields and citation (one style, one copy, one download menu). */
export function BookInfoSection({ source }: { source: Source }) {
  const toast = useToast()
  const [style, setStyle] = useCitationStyle()
  const [opened, setOpened] = useState(false)
  const lang = citationLang(source)
  const reference = useMemo(() => (opened ? formatCitation(source, style, { lang }) : null), [opened, source, style, lang])
  const slug = slugify(source.title)
  const rows = FIELDS.map(([label, get]) => [label, get(source)] as const).filter(([, v]) => v !== undefined && v !== '')

  return (
    <details className={styles.info} onToggle={(e) => setOpened(e.currentTarget.open)}>
      <summary className={styles.infoSummary}>Kitap bilgileri</summary>
      <div className={styles.infoBody}>
        {rows.length > 0 && (
          <dl className={styles.fields}>
            {rows.map(([label, v]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{v}</dd>
              </div>
            ))}
          </dl>
        )}
        <h3 className={styles.cardTitle}>Kaynakça</h3>
        <Field label="Atıf biçimi">
          <Select value={style} onChange={(e) => setStyle(e.target.value as CitationStyle)}>
            {CITATION_STYLES.map((st) => (
              <option key={st.id} value={st.id}>
                {st.label}
              </option>
            ))}
          </Select>
        </Field>
        {reference && (
          // The citation module escapes all user text; only its own <i> markup is HTML.
          <p className={styles.citation} lang={lang} dangerouslySetInnerHTML={{ __html: reference.html }} />
        )}
        <div className={styles.btnRow}>
          <Button
            icon={<CopyIcon size={16} />}
            onClick={async () =>
              reference && (await copyText(reference.text))
                ? toast.success('Kaynakça panoya kopyalandı.')
                : toast.error('Panoya kopyalanamadı.')
            }
          >
            Kopyala
          </Button>
          <DropdownMenu
            label="İndir"
            trigger={({ toggle, id, ref }) => (
              <Button ref={ref} id={id} icon={<DownloadIcon size={16} />} aria-haspopup="menu" onClick={toggle}>
                İndir
              </Button>
            )}
            items={[
              {
                label: 'BibTeX (.bib)',
                onSelect: () => downloadText(`${slug}.bib`, `${toBibTeX(source, bibtexKey(source))}\n`, 'application/x-bibtex'),
              },
              { label: 'RIS (.ris)', onSelect: () => downloadText(`${slug}.ris`, toRIS(source), 'application/x-research-info-systems') },
            ]}
          />
        </div>
      </div>
    </details>
  )
}
