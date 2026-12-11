import { describe, expect, it } from 'vitest'
import { classifySwipe, clampPage, edgeZone, pagedFitScale, pagedWindow } from './paged'

const base = { dx: 0, dy: 0, dt: 200, hasSelection: false, zoomed: false, multiTouch: false }

describe('classifySwipe', () => {
  it('swipe left is next, right is previous', () => {
    expect(classifySwipe({ ...base, dx: -90, dy: 10 })).toBe(1)
    expect(classifySwipe({ ...base, dx: 90, dy: -10 })).toBe(-1)
  })
  it('rejects short, diagonal and slow gestures', () => {
    expect(classifySwipe({ ...base, dx: -50 })).toBe(0)
    expect(classifySwipe({ ...base, dx: -90, dy: 70 })).toBe(0)
    expect(classifySwipe({ ...base, dx: -90, dt: 700 })).toBe(0)
  })
  it('never swipes with a selection, zoomed in or with two fingers', () => {
    expect(classifySwipe({ ...base, dx: -120, hasSelection: true })).toBe(0)
    expect(classifySwipe({ ...base, dx: -120, zoomed: true })).toBe(0)
    expect(classifySwipe({ ...base, dx: -120, multiTouch: true })).toBe(0)
  })
})

describe('edgeZone', () => {
  it('detects the 18% edges', () => {
    expect(edgeZone(10, 0, 1000)).toBe(-1)
    expect(edgeZone(990, 0, 1000)).toBe(1)
    expect(edgeZone(500, 0, 1000)).toBe(0)
    expect(edgeZone(1100, 100, 1000)).toBe(1)
    expect(edgeZone(110, 100, 1000)).toBe(-1)
    expect(edgeZone(-5, 0, 1000)).toBe(0)
    expect(edgeZone(5, 0, 0)).toBe(0)
  })
})

describe('clampPage / pagedWindow / pagedFitScale', () => {
  it('clamps', () => {
    expect(clampPage(0, 10)).toBe(1)
    expect(clampPage(11, 10)).toBe(10)
    expect(clampPage(5, 0)).toBe(1)
    expect(clampPage(Number.NaN, 10)).toBe(1)
  })
  it('window', () => {
    expect(pagedWindow(1, 5)).toEqual([1, 2])
    expect(pagedWindow(3, 5)).toEqual([2, 3, 4])
    expect(pagedWindow(5, 5)).toEqual([4, 5])
  })
  it('fits the limiting side', () => {
    expect(pagedFitScale(1000, 500, 600, 800, 0, 0.25, 4)).toBeCloseTo(0.625)
    expect(pagedFitScale(300, 2000, 600, 800, 0, 0.25, 4)).toBeCloseTo(0.5)
    expect(pagedFitScale(1000, 500, 0, 0, 0, 0.25, 4)).toBe(1)
  })
})
