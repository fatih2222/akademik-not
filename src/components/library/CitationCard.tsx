import { useMemo, useState } from 'react'
import type { Source } from '../../data'
import {
  CITATION_STYLES,
  bibtexKey,
  formatCitation,
  formatInText,
  toBibTeX,
  toRIS,
  type CitationStyle,
} from '../../features/citation'
import { Button, Card, CopyIcon, DownloadIcon, Field, Input, Select, useToast } from '../ui'
import { citationLang } from './format'
import { copyText, downloadText } from './clipboard'
import { slugify } from './text'
import { useCitationStyle } from './useCitationStyle'
import styles from './SourceDetail.module.css'

/** Reference-list entry, in-text citation preview and BibTeX / RIS export. */
export function CitationCard({ source }: { source: Source }) {
  const toast = useToast()
  const [style, setStyle] = useCitationStyle()
  const [page, setPage] = useState('')

  const lang = citationLang(source)
  const reference = useMemo(() => formatCitation(source, style, { lang }), [source, style, lang])
  const inText = useMemo(() => formatInText(source, style, { page: page.trim() || undefined, lang }), [source, style, page, lang])
  const slug = slugify(source.title)

  async function copy(text: string, what: string) {
    if (await copyText(text)) toast.success(`${what} panoya kopyalandı.`)
    else toast.error('Panoya kopyalanamadı. Metni elle seçip kopyalayabilirsiniz.')
  }

  return (
    <Card as="section" padding="lg" aria-labelledby="citation-heading">
      <h2 id="citation-heading" className={styles.cardTitle}>
        Kaynakça
      </h2>
      <Field label="Atıf biçimi">
        <Select value={style} onChange={(e) => setStyle(e.target.value as CitationStyle)}>
          {CITATION_STYLES.map((s) => (
            <option key={s.id} value={s.id}>
              {s.label}
            </option>
          ))}
        </Select>
      </Field>
      {/* The citation module escapes all user text; only its own <i> markup is HTML. */}
      <p className={styles.citation} lang={lang} dangerouslySetInnerHTML={{ __html: reference.html }} />
      <div className={styles.btnRow}>
        <Button size="sm" icon={<CopyIcon size={16} />} onClick={() => void copy(reference.text, 'Kaynakça')}>
          Kopyala
        </Button>
      </div>

      <div className={styles.inText}>
        <div className={styles.inTextRow}>
          <span className={styles.miniLabel}>Metin içi atıf</span>
          <code className={styles.inTextCode}>{inText.text}</code>
          <Button size="sm" variant="ghost" icon={<CopyIcon size={16} />} onClick={() => void copy(inText.text, 'Metin içi atıf')}>
            Kopyala
          </Button>
        </div>
        <Field label="Atıf için sayfa (isteğe bağlı)" className={styles.pageField}>
          <Input inputMode="numeric" value={page} placeholder="Örn. 42" onChange={(e) => setPage(e.target.value)} />
        </Field>
      </div>

      <div className={styles.exports}>
        {(
          [
            ['BibTeX', () => `${toBibTeX(source, bibtexKey(source))}\n`, `${slug}.bib`, 'application/x-bibtex'],
            ['RIS', () => toRIS(source), `${slug}.ris`, 'application/x-research-info-systems'],
          ] as const
        ).map(([label, build, filename, mime]) => (
          <div key={label} className={styles.exportRow}>
            <span className={styles.miniLabel}>{label}</span>
            <Button size="sm" icon={<CopyIcon size={16} />} onClick={() => void copy(build(), label)}>
              Kopyala
            </Button>
            <Button size="sm" icon={<DownloadIcon size={16} />} onClick={() => downloadText(filename, build(), mime)}>
              İndir
            </Button>
          </div>
        ))}
      </div>
    </Card>
  )
}
