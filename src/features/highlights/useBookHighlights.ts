import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../../data'
import { toHighlightItem, type HighlightItem } from './highlightItems'

/** Highlights of a source, stripped of editor documents and rects (cheap with hundreds). */
export function useBookHighlights(sourceId: string): HighlightItem[] | undefined {
  return useLiveQuery(async () => {
    const out: HighlightItem[] = []
    await db.notes
      .where('sourceId')
      .equals(sourceId)
      .each((n) => {
        if (n.deletedAt || !n.pdfAnchor) return
        const it = toHighlightItem(n)
        if (it) out.push(it)
      })
    return out
  }, [sourceId])
}
