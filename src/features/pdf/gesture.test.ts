import { describe, expect, it } from 'vitest'
import {
  clampRatio,
  distance,
  doubleTapTarget,
  isDoubleTap,
  midpoint,
  pinchRatio,
  placeFloatingBar,
  wheelZoomRatio,
} from './gesture'

describe('pinch math', () => {
  it('computes distance, midpoint and ratio', () => {
    expect(distance({ x: 0, y: 0 }, { x: 3, y: 4 })).toBe(5)
    expect(midpoint({ x: 0, y: 0 }, { x: 10, y: 20 })).toEqual({ x: 5, y: 10 })
    expect(pinchRatio(100, 150)).toBe(1.5)
    expect(pinchRatio(0, 150)).toBe(1)
  })
  it('clamps so the resulting scale stays in range', () => {
    expect(clampRatio(1, 10, 0.25, 4)).toBe(4)
    expect(clampRatio(2, 0.01, 0.25, 4)).toBeCloseTo(0.125)
    expect(clampRatio(1, 1.5, 0.25, 4)).toBe(1.5)
    expect(clampRatio(0, 2, 0.25, 4)).toBe(1)
  })
  it('turns ctrl+wheel deltas into a ratio', () => {
    expect(wheelZoomRatio(0)).toBe(1)
    expect(wheelZoomRatio(-10)).toBeGreaterThan(1)
    expect(wheelZoomRatio(10)).toBeLessThan(1)
    expect(wheelZoomRatio(1, 1)).toBeCloseTo(wheelZoomRatio(16))
  })
})

describe('double tap', () => {
  it('detects two close taps', () => {
    const a = { t: 1000, x: 100, y: 100 }
    expect(isDoubleTap(null, a)).toBe(false)
    expect(isDoubleTap(a, { t: 1200, x: 110, y: 105 })).toBe(true)
    expect(isDoubleTap(a, { t: 1500, x: 100, y: 100 })).toBe(false)
    expect(isDoubleTap(a, { t: 1100, x: 200, y: 100 })).toBe(false)
  })
  it('toggles between fit and 150%', () => {
    expect(doubleTapTarget(1.2, 1.2)).toBe(1.5)
    expect(doubleTapTarget(2, 1.2)).toBe('fit')
    expect(doubleTapTarget(1.45, 1.45)).toBeCloseTo(1.45 * 1.25)
  })
})

describe('placeFloatingBar', () => {
  const base = { selCenterX: 400, viewportWidth: 800, viewportHeight: 1000, coarse: false }
  it('goes below the selection when there is room', () => {
    expect(placeFloatingBar({ ...base, selTop: 100, selBottom: 120 }).y).toBe(130)
  })
  it('goes above near the bottom and keeps a larger gap on touch screens', () => {
    const mouse = placeFloatingBar({ ...base, selTop: 940, selBottom: 960 })
    const touch = placeFloatingBar({ ...base, coarse: true, selTop: 940, selBottom: 960 })
    expect(mouse.y).toBeLessThan(940)
    expect(touch.y).toBeLessThan(mouse.y)
  })
  it('clamps horizontally and never goes off the top', () => {
    expect(placeFloatingBar({ ...base, selCenterX: 5, selTop: 0, selBottom: 990 }).x).toBe(130)
    expect(placeFloatingBar({ ...base, selCenterX: 5000, selTop: 0, selBottom: 990 }).x).toBe(670)
    expect(placeFloatingBar({ ...base, selTop: 10, selBottom: 990 }).y).toBe(8)
  })
})
