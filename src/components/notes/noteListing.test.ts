import { describe, expect, it } from 'vitest'
import type { NoteKind } from '../../data/types'
import { daysLeft, dayLabel, greeting, relativeDay } from './dates'
import {
  filterNotes,
  groupNotes,
  kindCounts,
  sortNotes,
  takeNotes,
  type NoteLike,
} from './noteListing'

const DAY = 24 * 60 * 60 * 1000
const NOW = new Date('2026-06-15T12:00:00').getTime()

let n = 0
function note(p: Partial<NoteLike> & { kind?: NoteKind } = {}): NoteLike {
  n += 1
  return {
    id: `n${n}`,
    sourceId: null,
    kind: 'free',
    title: `Not ${n}`,
    plainText: '',
    tags: [],
    collectionIds: [],
    createdAt: NOW - n * DAY,
    updatedAt: NOW - n * DAY,
    ...p,
  }
}

const titles = new Map([
  ['sA', 'Ahlak'],
  ['sB', 'Çağ'],
  ['sZ', 'Zaman'],
])

describe('filterNotes / kindCounts', () => {
  const list = [
    note({ kind: 'quote', sourceId: 'sA', tags: ['Felsefe'], pinned: true }),
    note({ kind: 'thought', sourceId: 'sB', collectionIds: ['c1'] }),
    note({ kind: 'quote' }),
  ]

  it('filters by every dimension', () => {
    expect(filterNotes(list, { kind: 'quote' })).toHaveLength(2)
    expect(filterNotes(list, { sourceId: 'sA' })).toHaveLength(1)
    expect(filterNotes(list, { sourceId: 'none' })).toHaveLength(1)
    expect(filterNotes(list, { collectionId: 'c1' })).toHaveLength(1)
    expect(filterNotes(list, { tag: 'felsefe' })).toHaveLength(1)
    expect(filterNotes(list, { pinnedOnly: true })).toHaveLength(1)
    expect(filterNotes(list, {})).toHaveLength(3)
  })

  it('counts kinds', () => {
    expect(kindCounts(list)).toEqual({ all: 3, quote: 2, thought: 1, summary: 0, free: 0 })
  })
})

describe('sortNotes', () => {
  it('sorts by updated / created, pinned first when asked', () => {
    const a = note({ updatedAt: 10, createdAt: 30 })
    const b = note({ updatedAt: 20, createdAt: 20, pinned: true })
    const c = note({ updatedAt: 30, createdAt: 10 })
    expect(sortNotes([a, b, c], 'updated').map((x) => x.id)).toEqual([c.id, b.id, a.id])
    expect(sortNotes([a, b, c], 'created').map((x) => x.id)).toEqual([a.id, b.id, c.id])
    expect(sortNotes([a, b, c], 'updated', titles, { pinnedFirst: true }).map((x) => x.id)).toEqual([b.id, c.id, a.id])
  })

  it('sorts by source title (Turkish), then page; no source last', () => {
    const z = note({ sourceId: 'sZ', pageStart: 1 })
    const b2 = note({ sourceId: 'sB', pageStart: 20 })
    const b1 = note({ sourceId: 'sB', pageStart: 5 })
    const bNo = note({ sourceId: 'sB' })
    const a = note({ sourceId: 'sA', pageStart: 99 })
    const none = note()
    const sorted = sortNotes([none, z, bNo, b2, a, b1], 'source', titles, { pinnedFirst: true })
    expect(sorted.map((x) => x.id)).toEqual([a.id, b1.id, b2.id, bNo.id, z.id, none.id])
  })

  it('does not mutate the input', () => {
    const list = [note({ updatedAt: 1 }), note({ updatedAt: 2 })]
    const copy = [...list]
    sortNotes(list, 'updated')
    expect(list).toEqual(copy)
  })
})

describe('groupNotes / takeNotes', () => {
  it('groups by kind in the fixed kind order', () => {
    const list = [note({ kind: 'free' }), note({ kind: 'quote' }), note({ kind: 'free' })]
    const groups = groupNotes(list, 'kind')
    expect(groups.map((g) => g.label)).toEqual(['Alıntı', 'Serbest'])
    expect(groups[1].notes).toHaveLength(2)
  })

  it('groups by source with "Kaynaksız" last', () => {
    const list = [note(), note({ sourceId: 'sB' }), note({ sourceId: 'sA' }), note({ sourceId: 'sB' })]
    const groups = groupNotes(list, 'source', { sourceTitles: titles })
    expect(groups.map((g) => g.label)).toEqual(['Çağ', 'Ahlak', 'Kaynaksız'])
    expect(groups[0].notes).toHaveLength(2)
  })

  it('groups by day with Bugün / Dün labels', () => {
    const list = [
      note({ updatedAt: NOW - 1000 }),
      note({ updatedAt: NOW - 2000 }),
      note({ updatedAt: NOW - DAY }),
    ]
    const groups = groupNotes(list, 'day', { now: NOW })
    expect(groups.map((g) => g.label)).toEqual(['Bugün', 'Dün'])
    expect(groups[0].notes).toHaveLength(2)
  })

  it('none returns a single group (or nothing)', () => {
    expect(groupNotes([note()], 'none')).toHaveLength(1)
    expect(groupNotes([], 'none')).toHaveLength(0)
  })

  it('takeNotes limits across groups', () => {
    const groups = groupNotes([note({ kind: 'quote' }), note({ kind: 'quote' }), note({ kind: 'free' })], 'kind')
    const taken = takeNotes(groups, 2)
    expect(taken).toHaveLength(1)
    expect(taken[0].notes).toHaveLength(2)
    const three = takeNotes(groups, 3)
    expect(three.map((g) => g.notes.length)).toEqual([2, 1])
    expect(takeNotes(groups, 0)).toEqual([])
  })
})

describe('dates', () => {
  it('labels days', () => {
    expect(dayLabel(NOW, NOW)).toBe('Bugün')
    expect(dayLabel(NOW - DAY, NOW)).toBe('Dün')
    expect(relativeDay(NOW - 3 * DAY, NOW)).toBe('3 gün önce')
  })

  it('computes trash days left', () => {
    expect(daysLeft(NOW, 30 * DAY, NOW)).toBe(30)
    expect(daysLeft(NOW - 29.5 * DAY, 30 * DAY, NOW)).toBe(1)
    expect(daysLeft(NOW - 40 * DAY, 30 * DAY, NOW)).toBe(0)
  })

  it('greets by time of day', () => {
    expect(greeting(new Date('2026-01-01T08:00:00'))).toBe('Günaydın')
    expect(greeting(new Date('2026-01-01T14:00:00'))).toBe('İyi günler')
    expect(greeting(new Date('2026-01-01T20:00:00'))).toBe('İyi akşamlar')
    expect(greeting(new Date('2026-01-01T02:00:00'))).toBe('İyi geceler')
  })
})
