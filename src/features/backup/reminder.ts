import { useEffect, useState, useSyncExternalStore } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../../data/db'
import { BACKUP_CHANGED_EVENT, getLastExportAt } from './storage'

const DAYS_KEY = 'akademik-not:backupReminderDays'
const DAY_MS = 24 * 60 * 60 * 1000

/** 0 = reminder off. */
export type ReminderDays = 0 | 3 | 7 | 14
export const REMINDER_OPTIONS: ReminderDays[] = [0, 3, 7, 14]
export const DEFAULT_REMINDER_DAYS: ReminderDays = 7

export function getReminderDays(): ReminderDays {
  try {
    const raw = localStorage.getItem(DAYS_KEY)
    if (raw === null) return DEFAULT_REMINDER_DAYS
    const v = Number(raw)
    return (REMINDER_OPTIONS as number[]).includes(v) ? (v as ReminderDays) : DEFAULT_REMINDER_DAYS
  } catch {
    return DEFAULT_REMINDER_DAYS
  }
}

export function setReminderDays(days: ReminderDays): void {
  try {
    localStorage.setItem(DAYS_KEY, String(days))
  } catch {
    // ignore
  }
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(BACKUP_CHANGED_EVENT))
}

export interface BackupReminder {
  /** True when a backup reminder should be shown now. */
  due: boolean
  /** Whole days since the last backup; null when there never was one. */
  daysSince: number | null
}

/** Pure decision logic (tested). `hasData` false -> never nag an empty library. */
export function computeReminder(lastBackupAt: number | null, reminderDays: number, now: number, hasData: boolean): BackupReminder {
  const daysSince = lastBackupAt === null ? null : Math.max(0, Math.floor((now - lastBackupAt) / DAY_MS))
  const due = reminderDays > 0 && hasData && (daysSince === null || daysSince >= reminderDays)
  return { due, daysSince }
}

function subscribe(cb: () => void): () => void {
  window.addEventListener(BACKUP_CHANGED_EVENT, cb)
  window.addEventListener('storage', cb)
  return () => {
    window.removeEventListener(BACKUP_CHANGED_EVENT, cb)
    window.removeEventListener('storage', cb)
  }
}

const snapshot = () => `${getLastExportAt() ?? ''}|${getReminderDays()}`

/**
 * For the shell / home page: `const { due, daysSince } = useBackupReminder()` and show a banner
 * ("Son yedeğinizin üzerinden N gün geçti") linking to /settings. Reacts to backups made in this or
 * another tab and to the reminder setting; stays false while the library is empty.
 */
/** `loaded` is false until the note count has been read (the banner may still appear then). */
export function useBackupReminder(): BackupReminder & { loaded: boolean } {
  const snap = useSyncExternalStore(subscribe, snapshot, () => '|7')
  const hasData = useLiveQuery(async () => (await db.notes.count()) > 0, [])
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30 * 60 * 1000)
    return () => clearInterval(t)
  }, [])
  const [last, days] = snap.split('|')
  return { ...computeReminder(last === '' ? null : Number(last), Number(days), now, hasData ?? false), loaded: hasData !== undefined }
}
