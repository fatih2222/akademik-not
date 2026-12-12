import { describe, expect, it } from 'vitest'
import { canSpread, spreadFitDims, spreadLabel, spreadPages, spreadStart, spreadWindow, turnSpread } from './spread'

const portrait = { w: 595, h: 842 }

describe('canSpread', () => {
  it('needs a wide landscape container and portrait pages', () => {
    expect(canSpread(1280, 700, portrait)).toBe(true)
    expect(canSpread(900, 600, portrait)).toBe(true)
    // MagicPad 2 landscape reading area beside the sidebar; note panel open (square-ish): single page.
    expect(canSpread(944, 711, portrait)).toBe(true)
    expect(canSpread(700, 711, portrait)).toBe(false)
    // MagicPad 2 landscape reader with the note panel open: one page is clearly larger.
    expect(canSpread(744, 636, portrait)).toBe(false)
    // MagicPad 2 landscape reader, full width.
    expect(canSpread(1176, 636, portrait)).toBe(true)
    expect(canSpread(650, 400, portrait)).toBe(false)
    expect(canSpread(1280, 1400, portrait)).toBe(false)
    expect(canSpread(1280, 700, { w: 842, h: 595 })).toBe(false)
    expect(canSpread(1280, 700, undefined)).toBe(false)
  })
})

describe('spread pairing (cover alone)', () => {
  it('pairs 2-3, 4-5 and keeps the cover alone', () => {
    expect(spreadStart(1, 9)).toBe(1)
    expect(spreadStart(2, 9)).toBe(2)
    expect(spreadStart(3, 9)).toBe(2)
    expect(spreadStart(5, 9)).toBe(4)
    expect(spreadPages(1, 9)).toEqual([1])
    expect(spreadPages(2, 9)).toEqual([2, 3])
    expect(spreadPages(8, 8)).toEqual([8])
  })
  it('pairs 1-2, 3-4 without a lone cover', () => {
    expect(spreadStart(2, 9, false)).toBe(1)
    expect(spreadPages(1, 9, false)).toEqual([1, 2])
  })
  it('clamps garbage', () => {
    expect(spreadStart(0, 5)).toBe(1)
    expect(spreadStart(99, 5)).toBe(4)
  })
})

describe('turnSpread', () => {
  it('moves by whole spreads and stops at the ends', () => {
    expect(turnSpread(1, 1, 9)).toBe(2)
    expect(turnSpread(2, 1, 9)).toBe(4)
    expect(turnSpread(3, 1, 9)).toBe(4)
    expect(turnSpread(8, 1, 9)).toBe(8)
    expect(turnSpread(4, -1, 9)).toBe(2)
    expect(turnSpread(2, -1, 9)).toBe(1)
    expect(turnSpread(1, -1, 9)).toBe(1)
  })
  it('does not run past the last page', () => {
    expect(turnSpread(2, 1, 3)).toBe(2)
  })
})

describe('spreadWindow / fit / label', () => {
  it('keeps the neighbouring spreads', () => {
    expect(spreadWindow(4, 10)).toEqual([2, 3, 4, 5, 6, 7])
    expect(spreadWindow(1, 10)).toEqual([1, 2, 3])
  })
  it('sizes a spread as two pages', () => {
    expect(spreadFitDims([portrait]).w).toBe(595 * 2 + 2)
    expect(spreadFitDims([portrait, portrait]).h).toBe(842)
  })
  it('labels', () => {
    expect(spreadLabel([4, 5], 20)).toBe('4–5 / 20')
    expect(spreadLabel([1], 20)).toBe('1 / 20')
  })
})
