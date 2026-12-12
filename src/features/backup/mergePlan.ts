import type { Collection, Concept, Deletion, DeletionTable, Note, PdfInk, PdfPageText, ReadingSession, Source } from '../../data/types'
import type { DecodedBackup, DecodedCover, DecodedPdfFile } from './format'
import type { ReferenceReport } from './references'

export interface LocalSummary {
  sources: { id: string; updatedAt: number; pdfFileId?: string }[]
  notes: { id: string; updatedAt: number; sourceId?: string | null }[]
  collectionIds: string[]
  /** Local pdfFiles ids. Local records always carry a blob. */
  pdfFileIds: string[]
  pdfPageTextIds: string[]
  /** Local cover records (always carry a blob). */
  covers?: { sourceId: string; updatedAt: number }[]
  /** Local tombstones. */
  deletions?: Deletion[]
  /** Local concept pages. */
  concepts?: { tag: string; updatedAt: number }[]
  /** updatedAt = endedAt for sessions. */
  readingSessions?: { id: string; updatedAt: number }[]
  /** Local pen ink rows. */
  pdfInk?: { id: string; updatedAt: number }[]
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
  covers: MergeStat
  deletions: MergeStat
  concepts?: MergeStat
  readingSessions?: MergeStat
  pdfInk?: MergeStat
  /** Incoming notes whose sourceId was reset to null. */
  danglingFixed: number
  /** Incoming pdf records without blob that could not be imported (no local blob either). */
  pdfSkippedNoBlob: number
  /** Local records removed because the backup carries a newer tombstone. */
  removedLocally: { sources: number; notes: number; collections: number }
  /** Incoming records not added because they were deleted locally (newer tombstone). */
  skippedDeleted: number
  /** Other dangling references repaired in incoming records (set by mergeBackup, not by planMerge). */
  repairs?: ReferenceReport
}

export interface MergePlan {
  sourcesPut: Source[]
  notesPut: Note[]
  collectionsAdd: Collection[]
  /** Only records WITH a blob, not present locally. */
  pdfFilesAdd: (DecodedPdfFile & { blob: Blob })[]
  pdfPageTextsAdd: PdfPageText[]
  coversPut: (DecodedCover & { blob: Blob })[]
  deletionsPut: Deletion[]
  /** Incoming concepts that are new or newer than the local one. */
  conceptsPut: Concept[]
  readingSessionsPut: ReadingSession[]
  /** Incoming ink rows that are new or newer than the local one (never for deleted pdf files). */
  pdfInkPut: PdfInk[]
  sourcesDelete: string[]
  notesDelete: string[]
  collectionsDelete: string[]
  /** pdfFiles to delete (and their page texts). */
  pdfFilesDelete: string[]
  coversDelete: string[]
  /** Surviving local notes whose source was removed: set sourceId = null. */
  notesDetach: string[]
  result: MergeResult
}

const stat = (): MergeStat => ({ added: 0, updated: 0, kept: 0 })
const tid = (table: DeletionTable, id: string) => `${table}:${id}`

function planByUpdatedAt<T extends { id: string; updatedAt: number }>(
  local: { id: string; updatedAt: number }[],
  incoming: T[],
): { put: T[]; stat: MergeStat } {
  const map = new Map(local.map((l) => [l.id, l.updatedAt]))
  const put: T[] = []
  const s = stat()
  for (const rec of incoming) {
    const l = map.get(rec.id)
    if (l === undefined) {
      put.push(rec)
      s.added++
    } else if (rec.updatedAt > l) {
      put.push(rec)
      s.updated++
    } else s.kept++
  }
  return { put, stat: s }
}

/**
 * Pure merge planning: no I/O. Local records are never downgraded. Deletions only happen through
 * tombstones: a record is removed/not added when a tombstone with deletedAt >= its updatedAt exists.
 */
export function planMerge(local: LocalSummary, incoming: DecodedBackup): MergePlan {
  const localDeletions = local.deletions ?? []
  const localCovers = local.covers ?? []

  // Tombstone union (max deletedAt per id).
  const union = new Map<string, number>()
  const incomingTomb = new Map<string, number>()
  for (const d of localDeletions) union.set(d.id, Math.max(union.get(d.id) ?? 0, d.deletedAt))
  for (const d of incoming.deletions) {
    incomingTomb.set(d.id, d.deletedAt)
    union.set(d.id, Math.max(union.get(d.id) ?? 0, d.deletedAt))
  }
  const delStat = stat()
  const localTombMap = new Map(localDeletions.map((d) => [d.id, d.deletedAt]))
  const deletionsPut: Deletion[] = []
  for (const d of incoming.deletions) {
    const l = localTombMap.get(d.id)
    if (l === undefined) {
      deletionsPut.push(d)
      delStat.added++
    } else if (d.deletedAt > l) {
      deletionsPut.push(d)
      delStat.updated++
    } else delStat.kept++
  }

  /* ---- local removals (incoming tombstone newer than local record) ---- */
  const sourcesDelete = local.sources
    .filter((s) => (incomingTomb.get(tid('sources', s.id)) ?? -1) >= s.updatedAt)
    .map((s) => s.id)
  const notesDelete = local.notes
    .filter((n) => (incomingTomb.get(tid('notes', n.id)) ?? -1) >= n.updatedAt)
    .map((n) => n.id)
  const collectionsDelete = local.collectionIds.filter((id) => incomingTomb.has(tid('collections', id)))
  const removedSources = new Set(sourcesDelete)
  const removedNotes = new Set(notesDelete)
  const removedCollections = new Set(collectionsDelete)

  /* ---- incoming records skipped because deleted (union tombstone) ---- */
  const skippedSources = new Set<string>()
  const incomingSources = incoming.sources.filter((s) => {
    const d = union.get(tid('sources', s.id))
    if (d !== undefined && d >= s.updatedAt) {
      skippedSources.add(s.id)
      return false
    }
    return true
  })
  let skippedDeleted = skippedSources.size
  const incomingNotes = incoming.notes.filter((n) => {
    const d = union.get(tid('notes', n.id))
    if (d !== undefined && d >= n.updatedAt) {
      skippedDeleted++
      return false
    }
    return true
  })
  const incomingCollections = incoming.collections.filter((c) => {
    if (union.has(tid('collections', c.id))) {
      skippedDeleted++
      return false
    }
    return true
  })

  const src = planByUpdatedAt(local.sources, incomingSources)
  const note = planByUpdatedAt(local.notes, incomingNotes)
  const localColSet = new Set(local.collectionIds)
  const col = stat()
  const collectionsAdd: Collection[] = []
  for (const c of incomingCollections) {
    if (localColSet.has(c.id)) col.kept++
    else {
      collectionsAdd.push(c)
      col.added++
    }
  }

  // Local records that win over an incoming tombstone stay (resurrected edit); they are not in *Delete.
  const finalSourceIds = new Set<string>()
  for (const s of local.sources) if (!removedSources.has(s.id)) finalSourceIds.add(s.id)
  for (const s of incomingSources) finalSourceIds.add(s.id)
  let danglingFixed = 0
  const notesPut = note.put.map((n) => {
    if (n.sourceId !== null && !finalSourceIds.has(n.sourceId)) {
      danglingFixed++
      return { ...n, sourceId: null }
    }
    return n
  })
  const notesDetach = local.notes
    .filter((n) => !removedNotes.has(n.id) && n.sourceId != null && removedSources.has(n.sourceId))
    .map((n) => n.id)

  /* ---- pdf files / page texts follow their source ---- */
  const droppedFileIds = new Set<string>()
  for (const s of local.sources) if (removedSources.has(s.id) && s.pdfFileId) droppedFileIds.add(s.pdfFileId)
  for (const s of incoming.sources) if (skippedSources.has(s.id) && s.pdfFileId) droppedFileIds.add(s.pdfFileId)
  const pdfFilesDelete = [...droppedFileIds].filter((id) => local.pdfFileIds.includes(id))

  const pdfLocal = new Set(local.pdfFileIds)
  const pdfStat = stat()
  const pdfFilesAdd: MergePlan['pdfFilesAdd'] = []
  let pdfSkippedNoBlob = 0
  for (const p of incoming.pdfFiles) {
    if (droppedFileIds.has(p.id)) continue
    if (pdfLocal.has(p.id)) pdfStat.kept++
    else if (p.blob) {
      pdfFilesAdd.push({ ...p, blob: p.blob })
      pdfStat.added++
    } else pdfSkippedNoBlob++
  }
  const txtLocal = new Set(local.pdfPageTextIds)
  const txtStat = stat()
  const pdfPageTextsAdd: PdfPageText[] = []
  for (const t of incoming.pdfPageTexts) {
    if (droppedFileIds.has(t.fileId)) continue
    if (txtLocal.has(t.id)) txtStat.kept++
    else {
      pdfPageTextsAdd.push(t)
      txtStat.added++
    }
  }

  /* ---- covers: newer updatedAt wins; follow source deletion ---- */
  const coverLocal = new Map(localCovers.map((c) => [c.sourceId, c.updatedAt]))
  const coverStat = stat()
  const coversPut: MergePlan['coversPut'] = []
  for (const c of incoming.covers) {
    if (skippedSources.has(c.sourceId) || removedSources.has(c.sourceId)) continue
    const l = coverLocal.get(c.sourceId)
    if (l !== undefined && c.updatedAt <= l) coverStat.kept++
    else if (!c.blob) coverStat.kept++ // cannot import without the image
    else {
      coversPut.push({ ...c, blob: c.blob })
      if (l === undefined) coverStat.added++
      else coverStat.updated++
    }
  }
  const coversDelete = localCovers.map((c) => c.sourceId).filter((id) => removedSources.has(id))

  /* ---- concepts: newer updatedAt wins ---- */
  const conceptLocal = new Map((local.concepts ?? []).map((c) => [c.tag, c.updatedAt]))
  const conceptStat = stat()
  const conceptsPut: Concept[] = []
  for (const c of incoming.concepts) {
    const l = conceptLocal.get(c.tag)
    if (l === undefined) {
      conceptsPut.push(c)
      conceptStat.added++
    } else if (c.updatedAt > l) {
      conceptsPut.push(c)
      conceptStat.updated++
    } else conceptStat.kept++
  }

  const sess = planByUpdatedAt(
    local.readingSessions ?? [],
    incoming.readingSessions.map((r) => ({ ...r, updatedAt: r.endedAt })),
  )
  const readingSessionsPut: ReadingSession[] = incoming.readingSessions.filter((r) => sess.put.some((p) => p.id === r.id))

  const ink = planByUpdatedAt(local.pdfInk ?? [], incoming.pdfInk)

  return {
    sourcesPut: src.put,
    notesPut,
    collectionsAdd,
    pdfFilesAdd,
    pdfPageTextsAdd,
    coversPut,
    deletionsPut,
    conceptsPut,
    readingSessionsPut,
    pdfInkPut: ink.put.filter((r) => !droppedFileIds.has(r.fileId)),
    sourcesDelete,
    notesDelete,
    collectionsDelete,
    pdfFilesDelete,
    coversDelete,
    notesDetach,
    result: {
      sources: src.stat,
      notes: note.stat,
      collections: col,
      pdfFiles: pdfStat,
      pdfPageTexts: txtStat,
      covers: coverStat,
      deletions: delStat,
      concepts: conceptStat,
      readingSessions: sess.stat,
      pdfInk: ink.stat,
      danglingFixed,
      pdfSkippedNoBlob,
      removedLocally: {
        sources: removedSources.size,
        notes: removedNotes.size,
        collections: removedCollections.size,
      },
      skippedDeleted,
    },
  }
}
