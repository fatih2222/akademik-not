import { useMemo } from 'react'
import { deleteReadingSession, formatDuration, sessionPages, updateSource, useSessionsForSource, type Source } from '../../data'
import {
  CITATION_STYLES,
  bibtexKey,
  formatCitation,
  toBibTeX,
  toRIS,
  type CitationStyle,
} from '../../features/citation'
import { Button, CopyIcon, Input, DownloadIcon, DropdownMenu, Field, Select, useToast } from '../ui'
import { citationLang } from './format'
import { copyText, downloadText } from './clipboard'
import { slugify } from './text'
import { useCitationStyle } from './useCitationStyle'
import { sortChapters } from './chapters'
import styles from './SourceDetail.module.css'

const LANGUAGE_NAMES: Record<string, string> = {
  tr: 'Türkçe',
  en: 'İngilizce',
  de: 'Almanca',
  fr: 'Fransızca',
  ar: 'Arapça',
  fa: 'Farsça',
  ota: 'Osmanlıca',
  la: 'Latince',
  it: 'İtalyanca',
  es: 'İspanyolca',
  ru: 'Rusça',
}

/** Turkish language name for a known code; unknown codes are shown as they are. */
function languageLabel(code: string | undefined): string | undefined {
  if (!code) return code
  return LANGUAGE_NAMES[code.trim().toLowerCase()] ?? code
}

const FIELDS: [string, (s: Source) => string | number | undefined][] = [
  ['Yayınevi', (s) => s.publisher],
  ['Yıl', (s) => s.year],
  ['Baskı', (s) => s.edition],
  ['Şehir', (s) => s.city],
  ['Dil', (s) => languageLabel(s.language)],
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

type Chapter = NonNullable<Source['chapters']>[number]

function ChaptersEditor({ source }: { source: Source }) {
  const chapters = source.chapters ?? []
  const save = (next: Chapter[]) => void updateSource(source.id, { chapters: next.length ? next : undefined })
  return (
    <section className={styles.group}>
      <h2 className={styles.groupTitle}>Bölümler</h2>
      <div className={styles.card}>
      {chapters.map((c, i) => (
        <div key={i} className={styles.btnRow}>
          <Input
            aria-label="Bölüm başlığı"
            defaultValue={c.title}
            onBlur={(e) => e.target.value !== c.title && save(chapters.map((x, j) => (j === i ? { ...x, title: e.target.value } : x)))}
          />
          <Input
            aria-label="Başlangıç sayfası"
            inputMode="numeric"
            defaultValue={c.startPage}
            onBlur={(e) => {
              const n = parseInt(e.target.value, 10)
              if (n >= 0 && n !== c.startPage) save(sortChapters(chapters.map((x, j) => (j === i ? { ...x, startPage: n } : x))))
              else e.target.value = String(c.startPage)
            }}
          />
          <Button aria-label="Bölümü sil" onClick={() => save(chapters.filter((_, j) => j !== i))}>
            Sil
          </Button>
        </div>
      ))}
      <div className={styles.btnRow}>
        <Button
          onClick={() =>
            save(sortChapters([...chapters, { title: `Bölüm ${chapters.length + 1}`, startPage: (chapters.at(-1)?.startPage ?? 0) + 1 }]))
          }
        >
          Bölüm ekle
        </Button>
      </div>
      </div>
    </section>
  )
}

function ReadingHistory({ source }: { source: Source }) {
  const sessions = useSessionsForSource(source.id)
  const total = (sessions ?? []).reduce((a, s) => a + s.durationMs, 0)
  return (
    <section className={styles.group}>
      <h2 className={styles.groupTitle}>Okuma geçmişi</h2>
      <div className={styles.card}>
      {!sessions || sessions.length === 0 ? (
        <p className={styles.emptyHint}>Henüz okuma oturumu yok. Başlık bölümündeki “Okuma oturumu başlat” ile süre tutabilirsiniz.</p>
      ) : (
        <>
          <p>
            Toplam süre: <strong>{formatDuration(total)}</strong> · {sessions.length} oturum
          </p>
          <ul className={styles.sessionList}>
            {sessions.map((s) => {
              const pages = sessionPages(s)
              return (
                <li key={s.id} className={styles.sessionItem}>
                  <span>{new Date(s.startedAt).toLocaleDateString('tr-TR', { day: 'numeric', month: 'short', year: 'numeric' })}</span>
                  <span>{formatDuration(s.durationMs)}</span>
                  <span>
                    {s.fromPage !== undefined && s.toPage !== undefined ? `s. ${s.fromPage}–${s.toPage}${pages ? ` (${pages} sf.)` : ''}` : s.toPage !== undefined ? `s. ${s.toPage}` : ''}
                  </span>
                  <Button size="sm" variant="ghost" aria-label="Oturumu sil" onClick={() => void deleteReadingSession(s.id)}>
                    Sil
                  </Button>
                </li>
              )
            })}
          </ul>
        </>
      )}
      </div>
    </section>
  )
}

/** Collapsed-by-default bibliographic fields and citation (one style, one copy, one download menu). */
export function BookInfoSection({ source }: { source: Source }) {
  const toast = useToast()
  const [style, setStyle] = useCitationStyle()
  const lang = citationLang(source)
  const reference = useMemo(() => formatCitation(source, style, { lang }), [source, style, lang])
  const slug = slugify(source.title)
  const rows = FIELDS.map(([label, get]) => [label, get(source)] as const).filter(([, v]) => v !== undefined && v !== '')

  return (
    <div className={styles.side}>
      <section className={styles.group}>
        <h2 className={styles.groupTitle}>Bilgiler</h2>
        <div className={styles.card}>
          {rows.length > 0 ? (
            <dl className={styles.fields}>
              {rows.map(([label, v]) => (
                <div key={label} className={styles.fieldRow}>
                  <dt>{label}</dt>
                  <dd>{v}</dd>
                </div>
              ))}
            </dl>
          ) : (
            <p className={styles.emptyHint}>Henüz ayrıntı eklenmemiş. “Düzenle” ile yayınevi, yıl ve ISBN gibi bilgileri girebilirsiniz.</p>
          )}
        </div>
      </section>
        <ReadingHistory source={source} />
        <ChaptersEditor key={(source.chapters ?? []).map((c) => c.title + c.startPage).join('|')} source={source} />
        <section className={styles.group}>
        <h2 className={styles.groupTitle}>Kaynakça</h2>
        <div className={styles.card}>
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
        </section>
    </div>
  )
}
