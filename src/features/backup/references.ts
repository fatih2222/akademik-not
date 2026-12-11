import type { Collection, CoverRecord, Note, PdfPageText, Source } from '../../data/types'

/** What a repair pass changed (all counts are numbers of records touched). */
export interface ReferenceReport {
  /** Notes whose sourceId pointed at a missing source (set to null). */
  notesSourceCleared: number
  /** Sources whose pdfFileId pointed at a missing PDF (cleared). */
  sourcesPdfCleared: number
  /** Notes/sources that had missing collection ids removed. */
  collectionRefsStripped: number
  /** Collections whose parent was missing (set to null). */
  collectionParentsCleared: number
  /** PDF page texts of missing PDFs that were left out. */
  pageTextsDropped: number
  /** Cover images of missing sources that were left out. */
  coversDropped: number
}

export const emptyReport = (): ReferenceReport => ({
  notesSourceCleared: 0,
  sourcesPdfCleared: 0,
  collectionRefsStripped: 0,
  collectionParentsCleared: 0,
  pageTextsDropped: 0,
  coversDropped: 0,
})

export const totalRepairs = (r: ReferenceReport): number =>
  r.notesSourceCleared + r.sourcesPdfCleared + r.collectionRefsStripped + r.collectionParentsCleared + r.pageTextsDropped + r.coversDropped

export interface ValidIds {
  sourceIds: ReadonlySet<string>
  collectionIds: ReadonlySet<string>
  /** Ids of PDF files that will exist after the import (with a blob). */
  pdfFileIds: ReadonlySet<string>
}

export interface RepairInput<C = CoverRecord | { sourceId: string }> {
  sources: Source[]
  notes: Note[]
  collections?: Collection[]
  pdfPageTexts?: PdfPageText[]
  covers?: C[]
}

/**
 * Pure: returns copies with dangling references repaired (records are only copied when changed;
 * `updatedAt` is deliberately NOT bumped so merges are not affected).
 */
export function repairReferences<C extends { sourceId: string }>(
  input: RepairInput<C>,
  ids: ValidIds,
): { sources: Source[]; notes: Note[]; collections: Collection[]; pdfPageTexts: PdfPageText[]; covers: C[]; report: ReferenceReport } {
  const report = emptyReport()
  const stripCols = (cols: string[]): string[] | null => {
    const kept = cols.filter((c) => ids.collectionIds.has(c))
    return kept.length === cols.length ? null : kept
  }

  const sources = input.sources.map((s) => {
    let out = s
    if (s.pdfFileId !== undefined && !ids.pdfFileIds.has(s.pdfFileId)) {
      const { pdfFileId: _drop, ...rest } = out
      void _drop
      out = rest
      report.sourcesPdfCleared++
    }
    const kept = stripCols(out.collectionIds)
    if (kept) {
      out = { ...out, collectionIds: kept }
      report.collectionRefsStripped++
    }
    return out
  })

  const notes = input.notes.map((n) => {
    let out = n
    if (n.sourceId !== null && !ids.sourceIds.has(n.sourceId)) {
      out = { ...out, sourceId: null }
      report.notesSourceCleared++
    }
    const kept = stripCols(out.collectionIds)
    if (kept) {
      out = { ...out, collectionIds: kept }
      report.collectionRefsStripped++
    }
    return out
  })

  const collections = (input.collections ?? []).map((c) => {
    if (c.parentId !== null && !ids.collectionIds.has(c.parentId)) {
      report.collectionParentsCleared++
      return { ...c, parentId: null }
    }
    return c
  })

  const pdfPageTexts = (input.pdfPageTexts ?? []).filter((t) => {
    if (ids.pdfFileIds.has(t.fileId)) return true
    report.pageTextsDropped++
    return false
  })

  const covers = (input.covers ?? []).filter((c) => {
    if (ids.sourceIds.has(c.sourceId)) return true
    report.coversDropped++
    return false
  })

  return { sources, notes, collections, pdfPageTexts, covers, report }
}

export function mergeReports(a: ReferenceReport, b: ReferenceReport): ReferenceReport {
  return {
    notesSourceCleared: a.notesSourceCleared + b.notesSourceCleared,
    sourcesPdfCleared: a.sourcesPdfCleared + b.sourcesPdfCleared,
    collectionRefsStripped: a.collectionRefsStripped + b.collectionRefsStripped,
    collectionParentsCleared: a.collectionParentsCleared + b.collectionParentsCleared,
    pageTextsDropped: a.pageTextsDropped + b.pageTextsDropped,
    coversDropped: a.coversDropped + b.coversDropped,
  }
}

/** Turkish one-line-per-item description of a report (empty array when nothing was repaired). */
export function describeReport(r: ReferenceReport): string[] {
  const lines: string[] = []
  if (r.notesSourceCleared) lines.push(`${r.notesSourceCleared} notun kaynağı bulunamadığı için kaynaksız bırakıldı.`)
  if (r.sourcesPdfCleared) lines.push(`${r.sourcesPdfCleared} kaynağın PDF'i yedekte olmadığı için PDF bağlantısı kaldırıldı.`)
  if (r.collectionRefsStripped) lines.push(`${r.collectionRefsStripped} kayıttaki bulunamayan raf bağlantıları temizlendi.`)
  if (r.collectionParentsCleared) lines.push(`${r.collectionParentsCleared} rafın üst rafı bulunamadığı için üst düzeye alındı.`)
  if (r.pageTextsDropped) lines.push(`PDF'i olmayan ${r.pageTextsDropped} sayfa metni alınmadı.`)
  if (r.coversDropped) lines.push(`Kaynağı olmayan ${r.coversDropped} kapak görseli alınmadı.`)
  return lines
}
