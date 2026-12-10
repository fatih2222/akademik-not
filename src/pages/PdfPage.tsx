import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { PdfViewer } from '../features/pdf'
import { createNote, usePdfHighlights, useSourceByPdfFileId, type PdfAnchor } from '../data'
import { parsePositiveInt } from '../lib/format'

export function PdfPage() {
  const { fileId = '' } = useParams()
  const [search] = useSearchParams()
  const navigate = useNavigate()
  const source = useSourceByPdfFileId(fileId)
  const highlights = usePdfHighlights(source?.id)

  if (source === undefined || highlights === undefined) {
    return <div className="page muted">Yükleniyor…</div>
  }
  if (source === null) {
    return (
      <div className="page">
        <h1>PDF bulunamadı</h1>
        <Link to="/sources">Kaynaklara dön</Link>
      </div>
    )
  }

  const initialPage = parsePositiveInt(search.get('page') ?? '')

  async function onCreateHighlight(anchor: PdfAnchor) {
    const text = anchor.selectedText.trim()
    await createNote({
      sourceId: source!.id,
      kind: 'quote',
      title: text.length > 80 ? `${text.slice(0, 80)}…` : text,
      plainText: text,
      content: { type: 'plain', text },
      pageStart: anchor.page,
      pdfAnchor: anchor,
    })
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      <div className="row" style={{ padding: 'var(--space-2) var(--space-4)', borderBottom: '1px solid var(--color-border)' }}>
        <Link to={`/sources/${source.id}`}>← {source.title}</Link>
      </div>
      <div style={{ flex: 1, minHeight: 0, overflow: 'auto' }}>
        <PdfViewer
          fileId={fileId}
          initialPage={initialPage}
          highlights={highlights}
          onCreateHighlight={onCreateHighlight}
          onHighlightClick={(noteId) => navigate(`/notes/${noteId}`)}
        />
      </div>
    </div>
  )
}
