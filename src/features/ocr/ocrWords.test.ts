import { describe, expect, it } from 'vitest'
import { OCR_MAX_PIXELS, ocrRenderScale, wordsFromBlocks } from './ocrWords'

describe('ocrRenderScale', () => {
  it('keeps big pages under the pixel budget', () => {
    const s = ocrRenderScale(595, 842)
    expect(595 * s * 842 * s).toBeLessThanOrEqual(OCR_MAX_PIXELS + 1)
    expect(s).toBeGreaterThan(1)
  })
  it('does not magnify tiny pages without limit', () => {
    expect(ocrRenderScale(100, 100)).toBe(3)
  })
  it('falls back for a bad size', () => {
    expect(ocrRenderScale(0, 0)).toBe(1)
  })
})

describe('wordsFromBlocks', () => {
  it('flattens blocks in reading order', () => {
    const box = (x: number) => ({ x0: x, y0: 0, x1: x + 5, y1: 5 })
    const out = wordsFromBlocks([
      { paragraphs: [{ lines: [{ words: [{ text: 'a', bbox: box(0) }, { text: 'b', bbox: box(10) }] }] }] },
      { paragraphs: [{ lines: [{ words: [{ text: 'c', bbox: box(20) }] }] }] },
    ])
    expect(out.map((w) => w.text)).toEqual(['a', 'b', 'c'])
    expect(out[1]).toMatchObject({ x0: 10, x1: 15 })
  })
  it('tolerates missing data', () => {
    expect(wordsFromBlocks(null)).toEqual([])
    expect(wordsFromBlocks([{}, { paragraphs: [{}] }])).toEqual([])
  })
})
