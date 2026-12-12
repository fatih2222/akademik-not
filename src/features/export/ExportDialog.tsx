import { useEffect, useState } from 'react'
import { listSourcesFiltered } from '../../data'
import { CITATION_STYLES, type CitationStyle } from '../citation'
import {
  Button,
  Checkbox,
  Dialog,
  DownloadIcon,
  Field,
  Select,
  SegmentedControl,
  useToast,
} from '../../components/ui'
import { loadExportData, type ExportScope } from './load'
import { buildDocument, exportFileName } from './model'
import { renderMarkdown } from './markdown'
import styles from './ExportDialog.module.css'

export interface ExportDialogProps {
  open: boolean
  onClose: () => void
  scope: ExportScope
}

type Format = 'pdf' | 'docx' | 'md'
type Grouping = 'source' | 'date'

function downloadBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = fileName
  document.body.appendChild(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

const FORMAT_OPTIONS = [
  { value: 'pdf' as const, label: 'PDF (yazdır)' },
  { value: 'docx' as const, label: 'Word (.docx)' },
  { value: 'md' as const, label: 'Markdown (.md)' },
]

const GROUPING_OPTIONS = [
  { value: 'source' as const, label: 'Kaynağa göre' },
  { value: 'date' as const, label: 'Tarihe göre' },
]

export function ExportDialog({ open, onClose, scope }: ExportDialogProps) {
  const toast = useToast()
  const [format, setFormat] = useState<Format>('pdf')
  const [style, setStyle] = useState<CitationStyle>('apa')
  const [grouping, setGrouping] = useState<Grouping>('source')
  const [includePages, setIncludePages] = useState(true)
  const [includeTags, setIncludeTags] = useState(true)
  const [numbering, setNumbering] = useState(true)
  const [includeChildren, setIncludeChildren] = useState(true)
  const [busy, setBusy] = useState(false)
  /** Shelves without books have no citations: the citation and grouping options are hidden. */
  const [hasSources, setHasSources] = useState(true)
  const isShelf = scope.kind === 'collection'

  const shelfId = scope.kind === 'collection' ? scope.collectionId : null
  useEffect(() => {
    if (!open || !shelfId) return
    let alive = true
    void listSourcesFiltered({ collectionId: shelfId, sort: 'title' }).then((s) => {
      if (alive) setHasSources(s.length > 0)
    })
    return () => {
      alive = false
    }
  }, [open, shelfId])

  async function exportNow() {
    setBusy(true)
    try {
      const data = await loadExportData(scope, { includeChildren })
      const doc = buildDocument(
        { title: data.title, exportedAt: new Date(), sources: data.sources, looseNotes: data.looseNotes, linkTitles: data.linkTitles },
        { style, grouping: isShelf && hasSources ? grouping : 'source', includePages, includeTags, numbering },
      )
      if (format === 'pdf') {
        // Lazy: the HTML renderer and print helper stay out of the main bundle.
        const [{ renderHtml }, { printHtml }] = await Promise.all([import('./html'), import('./print')])
        await printHtml(renderHtml(doc), data.title)
        onClose()
        return
      }
      const fileName = exportFileName(data.title, format)
      if (format === 'docx') {
        // Lazy: keeps the docx package out of the main bundle.
        const { renderDocx } = await import('./docx')
        downloadBlob(await renderDocx(doc), fileName)
      } else {
        downloadBlob(new Blob([renderMarkdown(doc)], { type: 'text/markdown;charset=utf-8' }), fileName)
      }
      toast.success('Dosya hazırlandı.')
      onClose()
    } catch {
      toast.error(format === 'pdf' ? 'Yazdırma ekranı açılamadı. Lütfen tekrar deneyin.' : 'Dışa aktarılamadı. Lütfen tekrar deneyin.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Dışa aktar"
      dismissable={!busy}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            İptal
          </Button>
          <Button variant="primary" icon={<DownloadIcon size={18} />} loading={busy} onClick={() => void exportNow()}>
            {format === 'pdf' ? 'PDF olarak kaydet' : 'Dışa aktar'}
          </Button>
        </>
      }
    >
      <div className={styles.form}>
        <Field label="Biçim">
          <SegmentedControl aria-label="Biçim" options={FORMAT_OPTIONS} value={format} onChange={setFormat} />
        </Field>

        {format === 'pdf' && <p className={styles.hint}>Yazdırma ekranında yazıcı olarak “PDF olarak kaydet”i seçin.</p>}

        {hasSources && (
          <Field label="Atıf biçimi">
            <Select value={style} onChange={(e) => setStyle(e.target.value as CitationStyle)}>
              {CITATION_STYLES.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                </option>
              ))}
            </Select>
          </Field>
        )}

        {isShelf && hasSources && (
          <Field label="Gruplama">
            <SegmentedControl aria-label="Gruplama" options={GROUPING_OPTIONS} value={grouping} onChange={setGrouping} />
          </Field>
        )}

        <Checkbox label="Sayfa numaralarını ekle" checked={includePages} onChange={(e) => setIncludePages(e.target.checked)} />
        <Checkbox label="Etiketleri ekle" checked={includeTags} onChange={(e) => setIncludeTags(e.target.checked)} />
        <Checkbox label="Başlıkları numaralandır" checked={numbering} onChange={(e) => setNumbering(e.target.checked)} />
        {isShelf && <Checkbox label="Alt notları da ekle" checked={includeChildren} onChange={(e) => setIncludeChildren(e.target.checked)} />}
      </div>
    </Dialog>
  )
}
