/** Decides what a note page does when the stored note changes behind its back (other tab/window). */
export type ExternalChangeAction = 'ignore' | 'reload' | 'conflict'

export interface ExternalChangeInput {
  /** `updatedAt` of the row currently in the database. */
  dbUpdatedAt: number
  /** Newest `updatedAt` this tab loaded or wrote itself. */
  knownUpdatedAt: number
  /** The stored content/title differs from what this tab shows. */
  differs: boolean
  /** This tab has edits that are not yet written. */
  hasPending: boolean
}

export function decideExternalChange({ dbUpdatedAt, knownUpdatedAt, differs, hasPending }: ExternalChangeInput): ExternalChangeAction {
  if (dbUpdatedAt <= knownUpdatedAt) return 'ignore' // our own write (or older)
  if (!differs) return 'ignore' // e.g. pin toggle: nothing to reload
  return hasPending ? 'conflict' : 'reload'
}
