import { describe, expect, it } from 'vitest'
import {
  clampHeight,
  DEFAULT_HEIGHT,
  eraseAt,
  getStrokeOutline,
  MAX_HEIGHT,
  MIN_HEIGHT,
  outlineToPath,
  parseStrokesAttr,
  sanitizeStrokes,
  serializeStrokesAttr,
  simplifyPoints,
  smoothPoints,
  strokeHit,
  strokePath,
  strokesBottom,
  toPoints,
  type Pt,
  type StoredStroke,
} from './drawing'

const line: StoredStroke = { t: 'pen', c: 'ink', w: 5, p: [0, 0, 0.5, 50, 0, 0.5, 100, 0, 0.5] }

describe('sanitizeStrokes', () => {
  it('keeps valid strokes and drops malformed ones', () => {
    const out = sanitizeStrokes([line, null, { p: 'x' }, { p: [1, 2] }, { t: 'highlighter', c: 'nope', w: -3, p: [1, 2, 0.5, 3, 4, 0.5, 9] }])
    expect(out).toHaveLength(2)
    expect(out[1]).toEqual({ t: 'highlighter', c: 'ink', w: 26, p: [1, 2, 0.5, 3, 4, 0.5] })
  })
  it('returns [] for non-arrays', () => {
    expect(sanitizeStrokes(undefined)).toEqual([])
    expect(sanitizeStrokes({})).toEqual([])
  })
})

describe('attribute (de)serialization', () => {
  it('round-trips through JSON text', () => {
    expect(parseStrokesAttr(serializeStrokesAttr([line]))).toEqual([line])
  })
  it('tolerates garbage', () => {
    expect(parseStrokesAttr('not json')).toEqual([])
    expect(parseStrokesAttr(null)).toEqual([])
  })
})

describe('clampHeight', () => {
  it('clamps and defaults', () => {
    expect(clampHeight(undefined)).toBe(DEFAULT_HEIGHT)
    expect(clampHeight(NaN)).toBe(DEFAULT_HEIGHT)
    expect(clampHeight(5)).toBe(MIN_HEIGHT)
    expect(clampHeight(1e9)).toBe(MAX_HEIGHT)
    expect(clampHeight(300.4)).toBe(300)
  })
})

describe('simplifyPoints', () => {
  const pts: Pt[] = [0, 0.2, 0.4, 5, 5.1, 10].map((x) => ({ x, y: 0, pressure: 0.456 }))
  it('drops near-duplicates, keeps first and last, rounds', () => {
    const flat = simplifyPoints(pts, 0.9)
    expect(flat.slice(0, 3)).toEqual([0, 0, 0.46])
    expect(flat.slice(-3)).toEqual([10, 0, 0.46])
    expect(flat.length).toBe(9)
  })
  it('keeps a single tap as a dot', () => {
    expect(simplifyPoints([{ x: 3, y: 4, pressure: 0.5 }, { x: 3, y: 4, pressure: 0.5 }])).toEqual([3, 4, 0.5])
  })
})

describe('getStrokeOutline', () => {
  const pts = toPoints(line.p)
  it('is empty for no points and a circle for one', () => {
    expect(getStrokeOutline([], 5)).toEqual([])
    expect(getStrokeOutline([{ x: 10, y: 10, pressure: 0.5 }], 6).length).toBeGreaterThan(8)
  })
  it('wraps a horizontal line symmetrically', () => {
    const o = getStrokeOutline(pts, 10, false)
    const ys = o.map((v) => v[1])
    expect(Math.min(...ys)).toBeCloseTo(-5, 5)
    expect(Math.max(...ys)).toBeCloseTo(5, 5)
    // Round caps extend past the end points by the radius.
    const xs = o.map((v) => v[0])
    expect(Math.min(...xs)).toBeCloseTo(-5, 5)
    expect(Math.max(...xs)).toBeCloseTo(105, 5)
  })
  it('is wider where the pen presses harder', () => {
    const soft = getStrokeOutline(toPoints([0, 0, 0.1, 100, 0, 0.1, 200, 0, 0.1]), 10)
    const hard = getStrokeOutline(toPoints([0, 0, 0.9, 100, 0, 0.9, 200, 0, 0.9]), 10)
    const h = (o: number[][]) => Math.max(...o.map((v) => v[1])) - Math.min(...o.map((v) => v[1]))
    expect(h(hard)).toBeGreaterThan(h(soft))
  })
  it('ignores pressure for the highlighter (constant width)', () => {
    const a = getStrokeOutline(toPoints([0, 0, 0.1, 100, 0, 0.1, 200, 0, 0.1]), 20, false)
    const b = getStrokeOutline(toPoints([0, 0, 0.9, 100, 0, 0.9, 200, 0, 0.9]), 20, false)
    expect(a).toEqual(b)
  })
  it('produces finite numbers for a sharp turn', () => {
    const o = getStrokeOutline(toPoints([0, 0, 0.5, 20, 0, 0.5, 0, 1, 0.5]), 6)
    expect(o.every((v) => Number.isFinite(v[0]) && Number.isFinite(v[1]))).toBe(true)
  })
})

describe('paths', () => {
  it('closes the outline path', () => {
    const d = strokePath(line)
    expect(d.startsWith('M')).toBe(true)
    expect(d.endsWith('Z')).toBe(true)
    expect(d).toContain('Q')
  })
  it('handles degenerate outlines', () => {
    expect(outlineToPath([])).toBe('')
  })
  it('smoothPoints keeps the end points', () => {
    const p = toPoints([0, 0, 1, 10, 10, 1, 20, 0, 1])
    const s = smoothPoints(p)
    expect(s[0]).toEqual(p[0])
    expect(s[2]).toEqual(p[2])
    expect(s[1].y).toBeCloseTo(5)
  })
})

describe('eraser', () => {
  it('hits strokes near the circle and ignores far ones', () => {
    expect(strokeHit(line, 50, 6, 4)).toBe(true) // within radius + half width
    expect(strokeHit(line, 50, 40, 4)).toBe(false)
  })
  it('removes only touched strokes and keeps identity when nothing is hit', () => {
    const far: StoredStroke = { ...line, p: [0, 200, 0.5, 100, 200, 0.5] }
    const list = [line, far]
    expect(eraseAt(list, 50, 0, 3)).toEqual([far])
    expect(eraseAt(list, 500, 500, 3)).toBe(list)
  })
  it('erases a dot', () => {
    const dot: StoredStroke = { t: 'pen', c: 'red', w: 5, p: [30, 30, 0.5] }
    expect(strokeHit(dot, 32, 30, 2)).toBe(true)
  })
})

describe('strokesBottom', () => {
  it('finds the lowest edge', () => {
    expect(strokesBottom([])).toBe(0)
    expect(strokesBottom([{ ...line, p: [0, 10, 0.5, 5, 90, 0.5] }])).toBe(92.5)
  })
})
