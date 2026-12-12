import { describe, expect, it } from 'vitest'
import type { InkStroke } from '../../data'
import { appendPoint, denormalisePoint, eraseAt, finishPoints, normalisePoint, strokeHit } from './ink'

const line = (pts: number[], width = 0.002): InkStroke => ({ tool: 'pen', color: 'ink', width, points: pts })

describe('normalise / denormalise', () => {
  const box = { left: 100, top: 50, width: 400, height: 600 }
  it('maps client coordinates to the page and back', () => {
    const p = normalisePoint(300, 350, box)
    expect(p).toEqual({ x: 0.5, y: 0.5 })
    expect(denormalisePoint(p.x, p.y, box.width, box.height)).toEqual({ x: 200, y: 300 })
  })
  it('is zoom independent', () => {
    const half = { left: 0, top: 0, width: 200, height: 300 }
    const full = { left: 0, top: 0, width: 400, height: 600 }
    expect(normalisePoint(100, 150, half)).toEqual(normalisePoint(200, 300, full))
  })
  it('clamps to the page and survives a zero box', () => {
    expect(normalisePoint(-50, 9999, box)).toEqual({ x: 0, y: 1 })
    expect(normalisePoint(1, 1, { left: 0, top: 0, width: 0, height: 0 })).toEqual({ x: 0, y: 0 })
  })
})

describe('appendPoint / finishPoints', () => {
  it('drops points that are too close and rounds', () => {
    const pts: number[] = []
    expect(appendPoint(pts, 0.123456, 0.2, 1.4)).toBe(true)
    expect(appendPoint(pts, 0.12346, 0.2001, 1.4)).toBe(false)
    expect(appendPoint(pts, 0.2, 0.2, 1.4)).toBe(true)
    expect(pts).toEqual([0.1235, 0.2, 0.2, 0.2])
  })
  it('keeps the last pen position', () => {
    expect(finishPoints([0.1, 0.1, 0.2, 0.2], 0.2001, 0.2001)).toEqual([0.1, 0.1, 0.2, 0.2, 0.2001, 0.2001])
    expect(finishPoints([0.1, 0.1], 0.1, 0.1)).toEqual([0.1, 0.1])
  })
})

describe('eraser hit test', () => {
  const s = line([0.1, 0.5, 0.9, 0.5])
  it('hits near a segment and misses far away', () => {
    expect(strokeHit(s, 0.5, 0.51, 0.015, 1.4)).toBe(true) // 0.01 * 1.4 = 0.014 < 0.015
    expect(strokeHit(s, 0.5, 0.6, 0.015, 1.4)).toBe(false)
  })
  it('measures y in page widths (aspect)', () => {
    expect(strokeHit(s, 0.5, 0.52, 0.015, 1)).toBe(false) // 0.02 > 0.015 + width/2
    expect(strokeHit(s, 0.5, 0.52, 0.015, 0.5)).toBe(true)
  })
  it('hits a single dot and ignores empty strokes', () => {
    expect(strokeHit(line([0.3, 0.3]), 0.3, 0.3, 0.01, 1)).toBe(true)
    expect(strokeHit(line([]), 0.3, 0.3, 0.01, 1)).toBe(false)
  })
  it('eraseAt returns the same array when nothing is hit, else drops whole strokes', () => {
    const a = line([0.1, 0.1, 0.2, 0.1])
    const b = line([0.1, 0.8, 0.2, 0.8])
    const list = [a, b]
    expect(eraseAt(list, 0.9, 0.9, 0.01, 1)).toBe(list)
    expect(eraseAt(list, 0.15, 0.1, 0.01, 1)).toEqual([b])
  })
})
