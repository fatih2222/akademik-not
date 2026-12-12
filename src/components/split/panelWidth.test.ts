import { describe, expect, it } from 'vitest'
import { MAIN_MIN, PANEL_MIN, clampPanelWidth, maxPanelWidth, stepPanelWidth } from './panelWidth'

describe('panel width', () => {
  it('keeps the panel between 240px and what leaves 480px for the reader', () => {
    expect(clampPanelWidth(100, 1200)).toBe(PANEL_MIN)
    expect(clampPanelWidth(5000, 1200)).toBe(1200 - MAIN_MIN)
    expect(clampPanelWidth(300.4, 1200)).toBe(300)
  })
  it('never goes below the minimum on a small container', () => {
    expect(maxPanelWidth(600)).toBe(PANEL_MIN)
    expect(clampPanelWidth(400, 600)).toBe(PANEL_MIN)
  })
  it('steps 16px, or 64px with Shift, wider to the left', () => {
    expect(stepPanelWidth(300, 'wider', false, 1200)).toBe(316)
    expect(stepPanelWidth(300, 'narrower', true, 1200)).toBe(PANEL_MIN)
    expect(stepPanelWidth(300, 'wider', true, 1200)).toBe(364)
  })
  it('rejects garbage', () => {
    expect(clampPanelWidth(Number.NaN, 1200)).toBe(PANEL_MIN)
  })
})
