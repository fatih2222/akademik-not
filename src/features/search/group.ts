import type { SearchHit } from './searchIndex'

export interface PdfGroup {
  /** Stable key: the pdf file id (or source id). */
  key: string
  fileId: string
  sourceId?: string
  title: string
  /** Best score among the document's page hits. */
  score: number
  ts: number
  tags: string[]
  /** Best page hits (highest score first, then page order), at most `top`. */
  top: SearchHit[]
  /** All page hits of this document in page order. */
  all: SearchHit[]
  /** Number of page hits not in `top`. */
  more: number
}

/**
 * Groups PDF page hits into one entry per document. Groups are ordered by their best hit (relevance)
 * or by recency (`sort: 'newest'`); the first `top` hits are shown, the rest is a count ("N sayfada daha").
 */
export function groupPdfHits(hits: SearchHit[], opts: { top?: number; sort?: 'relevance' | 'newest' } = {}): PdfGroup[] {
  const top = opts.top ?? 3
  const byFile = new Map<string, SearchHit[]>()
  for (const h of hits) {
    if (h.type !== 'pdf') continue
    const fileId = h.fileId ?? h.sourceId ?? h.key
    const list = byFile.get(fileId)
    if (list) list.push(h)
    else byFile.set(fileId, [h])
  }
  const groups: PdfGroup[] = []
  for (const [fileId, list] of byFile) {
    const byScore = [...list].sort((a, b) => b.score - a.score || (a.page ?? 0) - (b.page ?? 0))
    const shown = byScore.slice(0, top).sort((a, b) => b.score - a.score || (a.page ?? 0) - (b.page ?? 0))
    const first = list[0]
    groups.push({
      key: fileId,
      fileId,
      sourceId: first.sourceId,
      title: first.title,
      score: byScore[0].score,
      ts: first.ts,
      tags: first.tags,
      top: shown,
      all: [...list].sort((a, b) => (a.page ?? 0) - (b.page ?? 0)),
      more: Math.max(0, list.length - shown.length),
    })
  }
  if (opts.sort === 'newest') groups.sort((a, b) => b.ts - a.ts || b.score - a.score)
  else groups.sort((a, b) => b.score - a.score || a.title.localeCompare(b.title, 'tr'))
  return groups
}
