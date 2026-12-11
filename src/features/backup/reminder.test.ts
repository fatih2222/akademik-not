import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { computeReminder, getReminderDays, setReminderDays } from './reminder'

const DAY = 24 * 60 * 60 * 1000

describe('computeReminder', () => {
  const now = 100 * DAY
  it('is never due when off or when there is no data', () => {
    expect(computeReminder(null, 0, now, true).due).toBe(false)
    expect(computeReminder(null, 7, now, false).due).toBe(false)
  })
  it('is due when never backed up (daysSince null) and data exists', () => {
    expect(computeReminder(null, 7, now, true)).toEqual({ due: true, daysSince: null })
  })
  it('uses whole days and the configured threshold', () => {
    expect(computeReminder(now - 2 * DAY, 3, now, true)).toEqual({ due: false, daysSince: 2 })
    expect(computeReminder(now - 3 * DAY, 3, now, true)).toEqual({ due: true, daysSince: 3 })
    expect(computeReminder(now - 13.9 * DAY, 14, now, true).due).toBe(false)
    expect(computeReminder(now + DAY, 3, now, true).daysSince).toBe(0)
  })
})

describe('reminder setting', () => {
  const store = new Map<string, string>()
  beforeEach(() => {
    store.clear()
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
    })
  })
  afterEach(() => vi.unstubAllGlobals())

  it('defaults to 7, persists valid values, ignores junk', () => {
    expect(getReminderDays()).toBe(7)
    setReminderDays(14)
    expect(getReminderDays()).toBe(14)
    setReminderDays(0)
    expect(getReminderDays()).toBe(0)
    store.set('akademik-not:backupReminderDays', '5')
    expect(getReminderDays()).toBe(7)
  })
})
