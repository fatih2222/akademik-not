import { describe, expect, it } from 'vitest'
import { loadSavedView, parseSavedView, saveView } from './savedView'

function memoryStorage() {
  const m = new Map<string, string>()
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) }
}

describe('savedView', () => {
  it('round-trips per file', () => {
    const s = memoryStorage()
    saveView('a', { page: 12 }, s)
    saveView('b', { page: 3 }, s)
    expect(loadSavedView('a', s)).toEqual({ page: 12 })
    expect(loadSavedView('b', s)).toEqual({ page: 3 })
    expect(loadSavedView('c', s)).toBeNull()
  })
  it('ignores a zoom stored by older versions', () => {
    expect(parseSavedView('{"page":4,"zoom":2}')).toEqual({ page: 4 })
    expect(parseSavedView('{"page":4,"zoom":"fit"}')).toEqual({ page: 4 })
  })
  it('rejects garbage', () => {
    expect(parseSavedView(null)).toBeNull()
    expect(parseSavedView('nope')).toBeNull()
    expect(parseSavedView('{"page":0}')).toBeNull()
    expect(parseSavedView('{"page":2.5}')).toBeNull()
  })
  it('never throws without storage', () => {
    expect(loadSavedView('a', null)).toBeNull()
    expect(() => saveView('a', { page: 1 }, null)).not.toThrow()
  })
})
