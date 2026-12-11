import type { Note, Source } from '../../data'

type Chapter = NonNullable<Source['chapters']>[number]

export function sortChapters(chapters: Chapter[]): Chapter[] {
  return [...chapters].sort((a, b) => a.startPage - b.startPage)
}

/**
 * Groups notes under the chapter whose startPage is the greatest one <= note.pageStart.
 * Notes before the first chapter go under "Giriş"; notes without a page under "Sayfasız".
 * Empty groups are omitted; input note order is preserved inside each group.
 */
export function groupNotesByChapter(
  notes: Note[],
  chapters: Chapter[],
): Array<{ title: string; startPage: number; notes: Note[] }> {
  const sorted = sortChapters(chapters)
  const buckets = sorted.map((c) => ({ title: c.title, startPage: c.startPage, notes: [] as Note[] }))
  const intro = { title: 'Giriş', startPage: -1, notes: [] as Note[] }
  const none = { title: 'Sayfasız', startPage: -2, notes: [] as Note[] }
  for (const n of notes) {
    if (n.pageStart == null) {
      none.notes.push(n)
      continue
    }
    let idx = -1
    for (let i = 0; i < sorted.length; i++) if (sorted[i].startPage <= n.pageStart) idx = i
    ;(idx < 0 ? intro : buckets[idx]).notes.push(n)
  }
  return [intro, ...buckets, none].filter((g) => g.notes.length > 0)
}
