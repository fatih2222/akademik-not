/**
 * Prints a single note as PDF (browser print dialog). Loaded lazily from the note menu.
 */
import { loadExportData } from './load'
import { buildDocument } from './model'
import { renderNoteHtml } from './html'
import { printHtml } from './print'

export async function printNote(noteId: string): Promise<void> {
  const data = await loadExportData({ kind: 'note', noteId })
  const doc = buildDocument(
    { title: data.title, exportedAt: new Date(), sources: data.sources, looseNotes: data.looseNotes },
    { style: 'apa', grouping: 'source', includePages: true, includeTags: true },
  )
  const note = doc.sections[0]?.notes[0]
  if (!note) throw new Error('Not bulunamadı.')
  const citation = data.sources.length > 0 ? doc.sections[0].heading : undefined
  await printHtml(renderNoteHtml(note, data.title, citation), data.title)
}
