import { db } from '../../data'

/**
 * Synchronous write-ahead journal for note edits. IndexedDB writes started while the page is
 * being closed (app swiped away, reload) are often cut off, so every edit is also mirrored to
 * localStorage at once; it is removed after the database write succeeds and replayed on the next
 * start if it is newer than the stored note.
 */
const PREFIX = 'akademik-not:draft:'

interface Draft {
  at: number
  patch: Record<string, unknown>
  /** Keys whose value is `undefined` (cleared); JSON would drop them. */
  cleared?: string[]
}

function read(noteId: string): Draft | null {
  try {
    const raw = localStorage.getItem(PREFIX + noteId)
    return raw ? (JSON.parse(raw) as Draft) : null
  } catch {
    return null
  }
}

/** Merges `patch` into the note's journal entry (newer keys win). */
export function journalEdit(noteId: string, patch: object) {
  try {
    const prev = read(noteId)
    const cleared = new Set(prev?.cleared ?? [])
    for (const [k, v] of Object.entries(patch)) {
      if (v === undefined) cleared.add(k)
      else cleared.delete(k)
    }
    const entry: Draft = { at: Date.now(), patch: { ...(prev?.patch ?? {}), ...patch }, cleared: [...cleared] }
    localStorage.setItem(PREFIX + noteId, JSON.stringify(entry))
  } catch {
    /* storage full: the regular autosave still runs */
  }
}

/** Drops the journal entry once everything written up to `writtenAt` is in the database. */
export function settleJournal(noteId: string, writtenAt: number) {
  const d = read(noteId)
  if (d && d.at <= writtenAt) localStorage.removeItem(PREFIX + noteId)
}

/** Replays journal entries that never reached the database. Returns how many notes were recovered. */
export async function recoverNoteDrafts(): Promise<number> {
  const keys: string[] = []
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i)
    if (k?.startsWith(PREFIX)) keys.push(k)
  }
  let recovered = 0
  for (const key of keys) {
    const id = key.slice(PREFIX.length)
    const d = read(id)
    if (!d) {
      localStorage.removeItem(key)
      continue
    }
    const note = await db.notes.get(id)
    if (note && note.updatedAt < d.at) {
      const cleared = Object.fromEntries((d.cleared ?? []).map((k) => [k, undefined]))
      await db.notes.update(id, { ...d.patch, ...cleared, updatedAt: d.at })
      recovered++
    }
    localStorage.removeItem(key)
  }
  return recovered
}
