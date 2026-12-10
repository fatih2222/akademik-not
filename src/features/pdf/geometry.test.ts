import { describe, expect, it } from 'vitest'
import {
  clientPointToPage,
  clientRectsToPageRects,
  hitTestRects,
  mergeLineRects,
  normalizeRect,
} from './geometry'

const page = { left: 100, top: 200, width: 400, height: 800 }

describe('normalizeRect', () => {
  it('normalizes relative to the page box', () => {
    const r = normalizeRect({ left: 200, top: 400, width: 100, height: 80 }, page)
    expect(r!.x).toBeCloseTo(0.25)
    expect(r!.y).toBeCloseTo(0.25)
    expect(r!.w).toBeCloseTo(0.25)
    expect(r!.h).toBeCloseTo(0.1)
  })
  it('clamps to the page and drops empty rects', () => {
    expect(normalizeRect({ left: 0, top: 0, width: 50, height: 50 }, page)).toBeNull()
    const r = normalizeRect({ left: 400, top: 900, width: 500, height: 500 }, page)
    expect(r!.x + r!.w).toBeLessThanOrEqual(1)
    expect(r!.y + r!.h).toBeLessThanOrEqual(1)
  })
  it('returns null for a degenerate page', () => {
    expect(normalizeRect({ left: 0, top: 0, width: 1, height: 1 }, { ...page, width: 0 })).toBeNull()
  })
})

describe('mergeLineRects', () => {
  it('merges adjacent rects on the same line', () => {
    const out = mergeLineRects([
      { x: 0.1, y: 0.1, w: 0.1, h: 0.02 },
      { x: 0.2, y: 0.101, w: 0.1, h: 0.02 },
      { x: 0.31, y: 0.1, w: 0.05, h: 0.02 },
    ])
    expect(out).toHaveLength(1)
    expect(out[0].x).toBeCloseTo(0.1)
    expect(out[0].w).toBeCloseTo(0.26)
  })
  it('keeps different lines separate, sorted top to bottom', () => {
    const out = mergeLineRects([
      { x: 0.1, y: 0.3, w: 0.2, h: 0.02 },
      { x: 0.1, y: 0.1, w: 0.2, h: 0.02 },
    ])
    expect(out.map((r) => r.y)).toEqual([0.1, 0.3])
  })
  it('does not bridge large horizontal gaps (columns)', () => {
    const out = mergeLineRects([
      { x: 0.05, y: 0.1, w: 0.2, h: 0.02 },
      { x: 0.6, y: 0.1, w: 0.2, h: 0.02 },
    ])
    expect(out).toHaveLength(2)
  })
  it('drops slivers', () => {
    expect(mergeLineRects([{ x: 0.1, y: 0.1, w: 0, h: 0.02 }])).toEqual([])
  })
})

describe('clientRectsToPageRects', () => {
  it('normalizes and merges', () => {
    const out = clientRectsToPageRects(
      [
        { left: 120, top: 300, width: 100, height: 16 },
        { left: 220, top: 300, width: 100, height: 16 },
      ],
      page,
    )
    expect(out).toHaveLength(1)
    expect(out[0].w).toBeCloseTo(0.5)
  })
})

describe('clientPointToPage', () => {
  it('maps a client point to 0..1 page coordinates', () => {
    const p = clientPointToPage(300, 600, page)
    expect(p!.x).toBeCloseTo(0.5)
    expect(p!.y).toBeCloseTo(0.5)
  })
  it('returns out-of-range values for points outside the page', () => {
    const p = clientPointToPage(50, 1100, page)
    expect(p!.x).toBeLessThan(0)
    expect(p!.y).toBeGreaterThan(1)
  })
  it('returns null for a degenerate page', () => {
    expect(clientPointToPage(1, 1, { ...page, height: 0 })).toBeNull()
  })
})

describe('hitTestRects', () => {
  const a = { id: 'a', rects: [{ x: 0.1, y: 0.1, w: 0.2, h: 0.05 }] }
  const b = {
    id: 'b',
    rects: [
      { x: 0.1, y: 0.3, w: 0.2, h: 0.05 },
      { x: 0.1, y: 0.5, w: 0.2, h: 0.05 },
    ],
  }
  it('finds the target whose rect contains the point', () => {
    expect(hitTestRects({ x: 0.2, y: 0.12 }, [a, b])).toBe('a')
    expect(hitTestRects({ x: 0.2, y: 0.52 }, [a, b])).toBe('b')
  })
  it('returns null outside every rect', () => {
    expect(hitTestRects({ x: 0.5, y: 0.5 }, [a, b])).toBeNull()
    expect(hitTestRects({ x: 0.2, y: 0.12 }, [])).toBeNull()
  })
  it('treats rect edges as inside', () => {
    expect(hitTestRects({ x: 0.1, y: 0.1 }, [a])).toBe('a')
    expect(hitTestRects({ x: 0.3, y: 0.15 }, [a])).toBe('a')
  })
  it('prefers the later (topmost) target on overlap', () => {
    const c = { id: 'c', rects: [{ x: 0.15, y: 0.1, w: 0.3, h: 0.05 }] }
    expect(hitTestRects({ x: 0.2, y: 0.12 }, [a, c])).toBe('c')
  })
})
