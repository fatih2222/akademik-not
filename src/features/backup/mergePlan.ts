import type { Collection, Note, PdfPageText, Source } from '../../data/types'
import type { DecodedBackup, DecodedPdfFile } from './format'

export interface LocalSummary {
  sources: { id: string; updatedAt: number }[]
  notes: { id: string; updatedAt: number }[]
  collectionIds: string[]
  /** Local pdfFiles ids. Local records always carry a blob. */
  pdfFileIds: string[]
  pdfPageTextIds: string[]
}

export interface MergeStat {
  added: number
  updated: number
  /** Local copy kept (same, or local newer / already present). */
  kept: number
}

export interface MergeResult {
  sources: MergeStat
  notes: MergeStat
  collections: MergeStat
  pdfFiles: MergeStat
  pdfPageTexts: MergeStat
  /** Incoming notes whose sourceId was reset to null. */
  danglingFixed: number
  /** Incoming pdf records without blob that could not be imported (no local blob either). */
  pdfSkippedNoBlob: number
}

export interface MergePlan {
  sourcesPut: Source[]
  notesPut: Note[]
  collectionsAdd: Collection[]
  /** Only records WITH a blob, not present locally. */
  pdfFilesAdd: (DecodedPdfFile & { blob: Blob })[]
  pdfPageTextsAdd: PdfPageText[]
  result: MergeResult
}

function planByUpdatedAt<T extends { id: string; updatedAt: number }>(
  local: { id: string; updatedAt: number }[],
  incoming: T[],
): { put: T[]; stat: MergeStat } {
  const map = new Map(local.map((l) => [l.id, l.updatedAt]))
  const put: T[] = []
  const stat: MergeStat = { added: 0, updated: 0, kept: 0 }
  for (const rec of incoming) {
    const l = map.get(rec.id)
    if (l === undefined) {
      put.push(rec)
      stat.added++
    } else if (rec.updatedAt > l) {
      put.push(rec)
      stat.updated++
    } else stat.kept++
  }
  return { put, stat }
}

function planAddOnly<T extends { id: string }>(localIds: string[], incoming: T[]) {
  const set = new Set(localIds)
  const add: T[] = []
  const stat: MergeStat = { added: 0, updated: 0, kept: 0 }
  for (const rec of incoming) {
    if (set.has(rec.id)) stat.kept++
    else {
      add.push(rec)
      stat.added++
    }
  }
  return { add, stat }
}

/** Pure merge planning: no I/O. Local records are never deleted or downgraded. */
export function planMerge(local: LocalSummary, incoming: DecodedBackup): MergePlan {
  const src = planByUpdatedAt(local.sources, incoming.sources)
  const note = planByUpdatedAt(local.notes, incoming.notes)
  const col = planAddOnly(local.collectionIds, incoming.collections)
  const txt = planAddOnly(local.pdfPageTextIds, incoming.pdfPageTexts)

  // Source ids that will exist after the merge.
  const finalSourceIds = new Set<string>([...local.sources.map((s) => s.id), ...incoming.sources.map((s) => s.id)])
  let danglingFixed = 0
  const notesPut = note.put.map((n) => {
    if (n.sourceId !== null && !finalSourceIds.has(n.sourceId)) {
      danglingFixed++
      return { ...n, sourceId: null }
    }
    return n
  })

  const pdfLocal = new Set(local.pdfFileIds)
  const pdfStat: MergeStat = { added: 0, updated: 0, kept: 0 }
  const pdfFilesAdd: MergePlan['pdfFilesAdd'] = []
  let pdfSkippedNoBlob = 0
  for (const p of incoming.pdfFiles) {
    if (pdfLocal.has(p.id)) pdfStat.kept++
    else if (p.blob) {
      pdfFilesAdd.push({ ...p, blob: p.blob })
      pdfStat.added++
    } else pdfSkippedNoBlob++
  }

  return {
    sourcesPut: src.put,
    notesPut,
    collectionsAdd: col.add,
    pdfFilesAdd,
    pdfPageTextsAdd: txt.add,
    result: {
      sources: src.stat,
      notes: note.stat,
      collections: col.stat,
      pdfFiles: pdfStat,
      pdfPageTexts: txt.stat,
      danglingFixed,
      pdfSkippedNoBlob,
    },
  }
}
