/**
 * Prints a note as PDF (browser print dialog), optionally with all its sub-notes. Loaded lazily from the note menu.
 * The first note carries the full "Not ağacı" block; each sub-note starts a new page with its tree number
 * and a one-line "Üst not: A › B" breadcrumb.
 */
import { db } from '../../data'
import { formatInText } from '../citation'
import { loadExportData } from './load'
import { buildDocument } from './model'
import { renderNotesHtml, type NotePageInput } from './html'
import { ancestorTitlesOf, breadcrumbOf, buildNoteTreeInfo } from './noteTree'
import { printHtml } from './print'

async function pageFor(noteId: string): Promise<{ input: NotePageInput; docTitle: string }> {
  const data = await loadExportData({ kind: 'note', noteId })
  const doc = buildDocument(
    { title: data.title, exportedAt: new Date(), sources: data.sources, looseNotes: data.looseNotes },
    { style: 'apa', grouping: 'source', includePages: true, includeTags: true },
  )
  const note = doc.sections[0]?.notes[0]
  if (!note) throw new Error('Not bulunamadı.')
  const citation = data.sources.length > 0 ? doc.sections[0].heading : undefined
  return { input: { note, title: data.title, citation }, docTitle: data.title }
}

export async function printNote(noteId: string, opts: { includeChildren?: boolean } = {}): Promise<void> {
  const [notes, sources] = await Promise.all([db.notes.toArray(), db.sources.toArray()])
  const sourceMap = new Map(sources.filter((s) => !s.deletedAt).map((s) => [s.id, s]))
  const info = buildNoteTreeInfo(notes, noteId, (id) => {
    const s = sourceMap.get(id)
    return s ? formatInText(s, 'apa').text.trim() || undefined : undefined
  })

  const first = await pageFor(noteId)
  first.input.tree = info ?? undefined
  if (info) first.input.breadcrumb = breadcrumbOf(info.ancestors)
  const items: NotePageInput[] = [first.input]

  if (info && opts.includeChildren) {
    for (const e of info.entries) {
      const p = await pageFor(e.id)
      p.input.number = e.number
      p.input.breadcrumb = breadcrumbOf(ancestorTitlesOf(info, e.id))
      items.push(p.input)
    }
  }
  await printHtml(renderNotesHtml(items, first.docTitle), first.docTitle)
}
