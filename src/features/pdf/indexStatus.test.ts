import { describe, expect, it } from 'vitest'
import { computeIndexStatus } from './indexStatus'

const text = (n: number) => Array.from({ length: n }, () => 500)
const blank = (n: number) => Array.from({ length: n }, () => 0)

describe('computeIndexStatus', () => {
  it('reports counts', () => {
    expect(computeIndexStatus(5, text(3))).toEqual({ indexedPages: 3, pageCount: 5, scannedLikely: false })
  })
  it('flags a fully empty document once enough pages are indexed', () => {
    expect(computeIndexStatus(200, blank(10)).scannedLikely).toBe(true)
    expect(computeIndexStatus(3, blank(3)).scannedLikely).toBe(true)
  })
  it('does not flag before enough pages were indexed (cover pages are empty)', () => {
    expect(computeIndexStatus(200, blank(3)).scannedLikely).toBe(false)
    expect(computeIndexStatus(0, blank(5)).scannedLikely).toBe(false)
  })
  it('does not flag documents that mostly have text', () => {
    expect(computeIndexStatus(100, [...blank(2), ...text(8)]).scannedLikely).toBe(false)
    expect(computeIndexStatus(100, [...blank(9), ...text(1)]).scannedLikely).toBe(true)
  })
  it('handles nothing indexed', () => {
    expect(computeIndexStatus(10, [])).toEqual({ indexedPages: 0, pageCount: 10, scannedLikely: false })
  })
})
