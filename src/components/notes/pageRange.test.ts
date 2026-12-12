import { describe, expect, it } from 'vitest'
import { formatPageRange, parsePage, parsePageRange, validatePageRange } from './pageRange'

describe('page range validation', () => {
  it('parses digits only', () => {
    expect(parsePage('')).toEqual({ value: undefined })
    expect(parsePage(' 12 ')).toEqual({ value: 12 })
    expect(parsePage('12abc').error).toBeTruthy()
    expect(parsePage('3.9').error).toBeTruthy()
    expect(parsePage('-4').error).toBeTruthy()
    expect(parsePage('0').error).toBeTruthy()
  })

  it('flags an end page before the start page', () => {
    const r = validatePageRange('10', '4')
    expect(r.ok).toBe(false)
    expect(r.end.error).toContain('küçük')
    expect(validatePageRange('10', '10').ok).toBe(true)
    expect(validatePageRange('10', '').ok).toBe(true)
    expect(validatePageRange('', '').ok).toBe(true)
  })
})

describe('single-field page range', () => {
  it.each([
    ['12', 12, undefined],
    ['12-18', 12, 18],
    ['12–18', 12, 18],
    ['12 - 18', 12, 18],
    ['s. 12–18', 12, 18],
    ['12-12', 12, undefined],
  ])('parses %s', (input, start, end) => {
    const r = parsePageRange(input)
    expect(r.error).toBeUndefined()
    expect([r.start, r.end]).toEqual([start, end])
  })
  it('accepts empty', () => {
    expect(parsePageRange('  ')).toEqual({ start: undefined, end: undefined })
  })
  it('rejects a reversed range and junk', () => {
    expect(parsePageRange('12-8').error).toContain('Bitiş başlangıçtan küçük')
    expect(parsePageRange('abc').error).toBe('Örnek: 12 ya da 12–18')
    expect(parsePageRange('0').error).toBeTruthy()
    expect(parsePageRange('1-2-3').error).toBeTruthy()
  })
  it('formats', () => {
    expect(formatPageRange(12, 18)).toBe('12–18')
    expect(formatPageRange(12, undefined)).toBe('12')
    expect(formatPageRange(undefined, 3)).toBe('')
  })
})
