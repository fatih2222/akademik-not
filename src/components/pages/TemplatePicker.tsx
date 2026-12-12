import { useMemo } from 'react'
import { getNote, pageLabel, usePageTree, type NoteKind } from '../../data'
import { FileTextIcon, PlusIcon, useToast } from '../ui'
import { useCreatePage } from './PageTree'
import { BUILTIN_TEMPLATES, TEMPLATES_PAGE_TITLE, docToPlainText, isTemplatesPageTitle } from './templates'
import styles from './TemplatePicker.module.css'

export interface AppliedTemplate {
  title: string
  kind: NoteKind
  content: unknown
  plainText: string
}

/** "Şablonla başla": shown on an empty page. Built-in templates plus sub-pages of the "Şablonlar" page. */
export function TemplatePicker({ noteId, onApply }: { noteId: string; onApply: (t: AppliedTemplate) => void }) {
  const tree = usePageTree()
  const toast = useToast()
  const createPage = useCreatePage()
  const templatesRoot = useMemo(() => tree?.roots.find((r) => isTemplatesPageTitle(r.title)), [tree])
  const own = templatesRoot ? (tree?.children.get(templatesRoot.id) ?? []).filter((n) => n.id !== noteId) : []

  async function applyOwn(id: string) {
    const n = await getNote(id)
    if (!n || n.deletedAt) return toast.error('Şablon bulunamadı.')
    onApply({ title: n.title, kind: n.kind, content: n.content, plainText: n.plainText || docToPlainText(n.content) })
  }

  return (
    <section className={styles.root} aria-label="Şablonla başla">
      <h2 className={styles.heading}>Şablonla başla</h2>
      <div className={styles.grid}>
        {BUILTIN_TEMPLATES.map((t) => (
          <button
            key={t.id}
            type="button"
            className={styles.card}
            title={t.description}
            onClick={() => {
              const now = new Date()
              const content = t.doc(now)
              onApply({ title: t.title(now), kind: t.kind, content, plainText: docToPlainText(content) })
            }}
          >
            <span className={styles.name}>{t.name}</span>
            <span className={styles.desc}>{t.description}</span>
          </button>
        ))}
        {own.map((n) => (
          <button key={n.id} type="button" className={`${styles.card} ${styles.own}`} title="Kendi şablonun" onClick={() => void applyOwn(n.id)}>
            <span className={styles.name}>
              <FileTextIcon size={14} aria-hidden="true" /> {pageLabel(n)}
            </span>
            <span className={styles.desc}>Kendi şablonun</span>
          </button>
        ))}
      </div>
      <details className={styles.more}>
        <summary>Kendi şablonlarım</summary>
        <p className={styles.hint}>
          Kendi şablonlarını yapmak için en üstte “{TEMPLATES_PAGE_TITLE}” adlı bir sayfa aç; altına koyduğun her sayfa burada şablon olarak çıkar.
          {!templatesRoot && (
            <button type="button" className={styles.link} onClick={() => void createTemplatesPage()}>
              <PlusIcon size={14} aria-hidden="true" /> “{TEMPLATES_PAGE_TITLE}” sayfasını oluştur
            </button>
          )}
        </p>
      </details>
    </section>
  )

  async function createTemplatesPage() {
    await createPage(null, { title: TEMPLATES_PAGE_TITLE })
  }
}
