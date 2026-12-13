import { describe, expect, it } from 'vitest'
import { PANEL_MAX_FRACTION, PANEL_MIN_FRACTION, clampPanelFraction, fractionFromWidth, minPanelFraction, stepPanelFraction } from './panelWidth'

describe('panel width as a fraction', () => {
  it('keeps the panel between 20% and 65% of the container', () => {
    expect(clampPanelFraction(0.1, 1200)).toBe(PANEL_MIN_FRACTION)
    expect(clampPanelFraction(0.9, 1200)).toBe(PANEL_MAX_FRACTION)
    expect(clampPanelFraction(0.4, 1200)).toBe(0.4)
  })
  it('raises the minimum to 240px on a small container', () => {
    expect(minPanelFraction(1200)).toBe(PANEL_MIN_FRACTION)
    expect(minPanelFraction(800)).toBeCloseTo(0.3, 5)
    expect(minPanelFraction(300)).toBe(PANEL_MAX_FRACTION)
  })
  it('converts an old pixel width', () => {
    expect(fractionFromWidth(360, 1200)).toBeCloseTo(0.3, 5)
    expect(fractionFromWidth(1000, 1200)).toBe(PANEL_MAX_FRACTION)
  })
  it('steps 16px, or 64px with Shift, wider to the left', () => {
    expect(stepPanelFraction(0.3, 'wider', false, 1200) * 1200).toBeCloseTo(376, 3)
    expect(stepPanelFraction(0.3, 'wider', true, 1200) * 1200).toBeCloseTo(424, 3)
    expect(stepPanelFraction(0.3, 'narrower', true, 1200) * 1200).toBeCloseTo(296, 3)
    expect(stepPanelFraction(0.22, 'narrower', true, 1200)).toBe(PANEL_MIN_FRACTION)
  })
  it('rejects garbage', () => {
    expect(clampPanelFraction(Number.NaN, 1200)).toBe(PANEL_MIN_FRACTION)
  })
})
