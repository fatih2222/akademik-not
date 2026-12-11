import { describe, expect, it } from 'vitest'
import { fitText, normalizeQuote, wrapText, type Measure } from './textLayout'

// Monospace-ish stub: every character is 10px wide.
const measure: Measure = (s) => s.length * 10

describe('normalizeQuote', () => {
  it('collapses whitespace and trims', () => {
    expect(normalizeQuote('  bir\n\n  iki\tüç  ')).toBe('bir iki üç')
  })
})

describe('wrapText', () => {
  it('wraps words greedily within maxWidth', () => {
    expect(wrapText('bir iki üç dört', 90, measure)).toEqual(['bir iki', 'üç dört'])
  })
  it('keeps explicit paragraph breaks', () => {
    expect(wrapText('bir\niki', 1000, measure)).toEqual(['bir', 'iki'])
  })
  it('breaks a word that is wider than the line by character', () => {
    expect(wrapText('abcdefgh', 30, measure)).toEqual(['abc', 'def', 'gh'])
  })
  it('returns no lines for empty text', () => {
    expect(wrapText('', 100, measure)).toEqual([])
  })
  it('never produces a line wider than maxWidth', () => {
    const lines = wrapText('çok uzun bir cümle ve bazı kelimeler supercalifragilistik', 120, measure)
    for (const line of lines) expect(measure(line)).toBeLessThanOrEqual(120)
  })
})

describe('fitText', () => {
  const base = {
    maxWidth: 200,
    maxHeight: 1000,
    minSize: 20,
    maxSize: 60,
    lineHeightRatio: 1.5,
    measureAt: () => measure,
  }

  it('picks the largest size that fits (starting at maxSize)', () => {
    const r = fitText('kısa', base)
    expect(r.fontSize).toBe(60)
    expect(r.lines).toEqual(['kısa'])
    expect(r.truncated).toBe(false)
  })

  it('shrinks the font until the text fits the height', () => {
    const text = 'bu metin epey uzun olduğu için küçülmesi gerekiyor'
    const r = fitText(text, { ...base, maxHeight: 120 })
    expect(r.fontSize).toBeLessThan(60)
    expect(r.lines.length * r.lineHeight).toBeLessThanOrEqual(120)
    expect(r.truncated).toBe(false)
  })

  it('cuts with an ellipsis when even the minimum size does not fit', () => {
    const text = 'kelime '.repeat(200)
    const r = fitText(text, { ...base, maxHeight: 60 })
    expect(r.fontSize).toBe(20)
    expect(r.truncated).toBe(true)
    expect(r.lines.length * r.lineHeight).toBeLessThanOrEqual(60)
    expect(r.lines[r.lines.length - 1].endsWith('…')).toBe(true)
    for (const line of r.lines) expect(measure(line)).toBeLessThanOrEqual(200)
  })
})
