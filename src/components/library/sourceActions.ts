import {
  createSource,
  removeCover,
  setCover,
  setReadingStatus,
  sourceStatus,
  updateSource,
  type Source,
} from '../../data'
import type { CoverChange, SourceFormValues } from '../SourceForm'

export async function applyCoverChange(sourceId: string, change: CoverChange): Promise<void> {
  if (change.kind === 'set') await setCover(sourceId, change.blob)
  else if (change.kind === 'remove') await removeCover(sourceId)
}

/** Creates a source from form values (status/dates handled via setReadingStatus) and stores its cover. */
export async function createSourceFromForm(values: SourceFormValues, cover: CoverChange): Promise<Source> {
  const { status, currentPage, ...rest } = values
  const created = await createSource({ ...rest, currentPage })
  if (status && status !== 'to-read') {
    await setReadingStatus(created.id, status)
    // 'finished' fills currentPage with totalPages; keep an explicit page for other states.
    if (currentPage != null && status !== 'finished') await updateSource(created.id, { currentPage })
  }
  // The book exists from here on: a cover that does not fit must not make the user save it twice.
  await applyCoverChange(created.id, cover).catch(() => undefined)
  return created
}

/** Saves form values onto an existing source. */
export async function updateSourceFromForm(initial: Source, values: SourceFormValues, cover: CoverChange): Promise<void> {
  const { status, ...rest } = values
  await updateSource(initial.id, rest)
  if (status && status !== sourceStatus(initial)) await setReadingStatus(initial.id, status)
  await applyCoverChange(initial.id, cover)
}
