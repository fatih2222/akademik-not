import { openPdfBlob } from './pdfjs'

/** Pure: "my_file-name.pdf" -> "my file name". */
export function titleFromFileName(name: string): string {
  const base = name.replace(/\.pdf$/i, '').replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim()
  return base || name
}

/** Pure: a PDF metadata title if it is meaningful, else the cleaned file name. */
export function pickPdfTitle(metaTitle: unknown, fileName: string): string {
  if (typeof metaTitle === 'string') {
    const t = metaTitle
      .replace(/^microsoft word\s*-\s*/i, '')
      .replace(/\s+/g, ' ')
      .trim()
    if (t.length >= 2 && !/^(untitled|adsız|başlıksız)(\s*\d*)?$/i.test(t) && !/\.(docx?|pdf|tex|indd)$/i.test(t)) return t
  }
  return titleFromFileName(fileName)
}

/** Reads the PDF metadata title (best effort) and falls back to the file name. */
export async function readPdfTitle(file: File): Promise<string> {
  let task: Awaited<ReturnType<typeof openPdfBlob>> | undefined
  try {
    task = await openPdfBlob(file)
    const pdf = await task.promise
    const meta = await pdf.getMetadata()
    return pickPdfTitle((meta.info as { Title?: unknown } | undefined)?.Title, file.name)
  } catch {
    return titleFromFileName(file.name)
  } finally {
    void task?.destroy()
  }
}
