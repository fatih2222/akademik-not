import { describe, expect, it } from 'vitest'
import { MAX_CANVAS_PIXELS, renderPixelScale } from './renderScale'

describe('renderPixelScale', () => {
  it('caps the device pixel ratio at 2', () => {
    expect(renderPixelScale(2.5, 800, 1000)).toBe(2)
    expect(renderPixelScale(1, 800, 1000)).toBe(1)
    expect(renderPixelScale(1.5, 800, 1000)).toBe(1.5)
  })
  it('shrinks to stay within the pixel budget', () => {
    const s = renderPixelScale(2, 3000, 4000)
    expect(s).toBeLessThan(2)
    expect(3000 * 4000 * s * s).toBeLessThanOrEqual(MAX_CANVAS_PIXELS + 1)
  })
  it('survives bad input', () => {
    expect(renderPixelScale(NaN, 100, 100)).toBe(1)
    expect(renderPixelScale(2, 0, 0)).toBe(2)
  })
})
