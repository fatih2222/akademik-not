import { describe, expect, it } from 'vitest'
import { flattenOutline, resolveDestPage, type DestResolver } from './outline'

describe('flattenOutline', () => {
  it('flattens nested items with depth and fills empty titles', () => {
    const flat = flattenOutline([
      { title: 'Giriş', dest: 'a', items: [{ title: ' ', dest: 'b', items: [] }] },
      { title: 'Sonuç', dest: null, items: [] },
    ])
    expect(flat.map((f) => [f.title, f.depth])).toEqual([
      ['Giriş', 0],
      ['(adsız)', 1],
      ['Sonuç', 0],
    ])
    expect(flattenOutline(null)).toEqual([])
  })
})

describe('resolveDestPage', () => {
  const doc: DestResolver = {
    getDestination: async (id) => (id === 'chap2' ? [{ num: 7, gen: 0 }, { name: 'XYZ' }] : null),
    getPageIndex: async (ref) => ((ref as { num: number }).num === 7 ? 41 : 0),
  }
  it('resolves named destinations and explicit arrays', async () => {
    expect(await resolveDestPage(doc, 'chap2')).toBe(42)
    expect(await resolveDestPage(doc, [{ num: 7, gen: 0 }])).toBe(42)
    expect(await resolveDestPage(doc, [3])).toBe(4)
  })
  it('returns null for unknown or broken destinations', async () => {
    expect(await resolveDestPage(doc, 'nope')).toBeNull()
    expect(await resolveDestPage(doc, null)).toBeNull()
    expect(await resolveDestPage(doc, [])).toBeNull()
    const broken: DestResolver = {
      getDestination: async () => {
        throw new Error('x')
      },
      getPageIndex: async () => 0,
    }
    expect(await resolveDestPage(broken, 'a')).toBeNull()
  })
})
