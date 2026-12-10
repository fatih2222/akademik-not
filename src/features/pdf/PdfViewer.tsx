import type { Note, PdfAnchor } from '../../data'

export interface PdfViewerProps {
  fileId: string
  initialPage?: number
  highlights: Note[]
  onCreateHighlight: (anchor: PdfAnchor) => void
  onHighlightClick?: (noteId: string) => void
}

/** PLACEHOLDER: lists highlights only. Replaced by the real PDF reader. */
export function PdfViewer({ fileId, initialPage, highlights, onHighlightClick }: PdfViewerProps) {
  return (
    <div style={{ padding: 'var(--space-4)' }}>
      <p>PDF okuyucu henüz hazır değil. (dosya: {fileId}, sayfa: {initialPage ?? 1})</p>
      <ul>
        {highlights.map((h) => (
          <li key={h.id}>
            <button type="button" onClick={() => onHighlightClick?.(h.id)}>
              s. {h.pdfAnchor?.page}: {h.pdfAnchor?.selectedText}
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}
