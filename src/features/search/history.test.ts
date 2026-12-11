import { describe, expect, it } from 'vitest'
import { createSearchHistory, type StorageLike } from './history'

const mem = (): StorageLike & { data: Map<string, string> } => {
  const data = new Map<string, string>()
  return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) }
}

describe('search history', () => {
  it('keeps the last 10 recents, newest first, de-duplicated, ignoring short queries', () => {
    const h = createSearchHistory(mem())
    for (let i = 0; i < 12; i++) h.addRecent(`sorgu ${i}`)
    h.addRecent('x')
    h.addRecent('SORGU 5')
    const r = h.getRecent()
    expect(r).toHaveLength(10)
    expect(r[0]).toBe('SORGU 5')
    expect(r.filter((q) => q.toLowerCase() === 'sorgu 5')).toHaveLength(1)
    h.removeRecent('SORGU 5')
    expect(h.getRecent()).toHaveLength(9)
    h.clearRecent()
    expect(h.getRecent()).toEqual([])
  })
  it('saves, de-duplicates, persists and removes searches', () => {
    const s = mem()
    const h = createSearchHistory(s)
    const a = h.save({ name: 'Kant', query: 'kant', filters: { k: 'quote', g: '' } })!
    expect(a.filters).toEqual({ k: 'quote' })
    expect(h.save({ name: 'Yeni ad', query: 'kant', filters: { k: 'quote' } })!.id).toBe(a.id)
    expect(h.getSaved()).toHaveLength(1)
    expect(h.isSaved('kant', { k: 'quote' })).toBe(true)
    expect(h.save({ name: '', query: '  ' })).toBeNull()
    expect(createSearchHistory(s).getSaved()[0].name).toBe('Yeni ad')
    h.removeSaved(a.id)
    expect(h.getSaved()).toEqual([])
  })
  it('notifies subscribers with a new snapshot and survives corrupt storage', () => {
    const s = mem()
    s.data.set('akademik-not:savedSearches', '{oops')
    const h = createSearchHistory(s)
    let n = 0
    h.subscribe(() => n++)
    const before = h.getRecent()
    h.addRecent('merhaba')
    expect(n).toBe(1)
    expect(h.getRecent()).not.toBe(before)
    expect(h.getSaved()).toEqual([])
  })
})
