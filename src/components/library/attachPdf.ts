import { db, updateSource } from '../../data'
import { indexPdfText } from '../../features/pdf'
import { looksLikePdf } from './usePdfUpload'

/** Pure: is this a PDF by name or type? */
export function isPdfFile(file: Pick<File, 'name' | 'type'>): boolean {
  return /\.pdf$/i.test(file.name) || file.type === 'application/pdf'
}

/**
 * Stores `file` as the PDF of an existing source (the "Kitap ekle" dialog's optional PDF field)
 * and starts text indexing in the background. Throws when the file is not a PDF.
 */
export async function attachPdfToSource(sourceId: string, file: File): Promise<void> {
  if (!isPdfFile(file) || !looksLikePdf(await file.slice(0, 1024).text())) throw new Error('not-a-pdf')
  const pdfFile = { id: crypto.randomUUID(), name: file.name, size: file.size, blob: file, createdAt: Date.now() }
  await db.pdfFiles.add(pdfFile)
  await updateSource(sourceId, { pdfFileId: pdfFile.id })
  void indexPdfText(pdfFile.id)
}
