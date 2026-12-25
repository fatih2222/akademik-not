// Pen ink on PDF pages (v6): one row per (file, page), strokes in page-normalised coordinates.
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from './db'
import type { InkStroke, PdfInk } from './types'

export const pdfInkId = (fileId: string, page: number) => `${fileId}:${page}`

export function getPageInk(fileId: string, page: number): Promise<PdfInk | undefined> {
  return db.pdfInk.get(pdfInkId(fileId, page))
}

/** Replace the strokes of a page; an empty list keeps an empty row when one exists (so older merges do not revive it). Returns the saved row or null. */
export async function savePageInk(fileId: string, page: number, strokes: InkStroke[], now = Date.now()): Promise<PdfInk | null> {
  const id = pdfInkId(fileId, page)
  if (strokes.length === 0) {
    // An emptied page keeps an empty row, so merging an older backup does not bring the ink back.
    if (await db.pdfInk.get(id)) await db.pdfInk.put({ id, fileId, page, strokes: [], updatedAt: now })
    return null
  }
  const row: PdfInk = { id, fileId, page, strokes, updatedAt: now }
  await db.pdfInk.put(row)
  return row
}

export async function deletePageInk(fileId: string, page: number): Promise<void> {
  await db.pdfInk.delete(pdfInkId(fileId, page))
}

export async function deleteFileInk(fileId: string): Promise<void> {
  await db.pdfInk.where('fileId').equals(fileId).delete()
}

export function listFileInk(fileId: string): Promise<PdfInk[]> {
  return db.pdfInk.where('fileId').equals(fileId).toArray()
}

/** Live ink rows of one PDF (undefined while loading). */
export function useFileInk(fileId: string | undefined): PdfInk[] | undefined {
  return useLiveQuery(() => (fileId ? listFileInk(fileId) : Promise.resolve([] as PdfInk[])), [fileId])
}
