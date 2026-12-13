import { describe, expect, it } from 'vitest'
import { typicalPageWidth } from './pageWidth'

describe('typicalPageWidth', () => {
  it('ignores a small cover', () => {
    expect(typicalPageWidth([{ w: 200 }, { w: 432 }, { w: 432 }, { w: 432 }])).toBe(432)
  })
  it('ignores a rare fold-out', () => {
    expect(typicalPageWidth([{ w: 432 }, { w: 432 }, { w: 1200 }, { w: 432 }])).toBe(432)
  })
  it('has no answer without sizes', () => {
    expect(typicalPageWidth([])).toBeUndefined()
  })
})
