import { describe, expect, it } from 'vitest'
import { parsePage, validatePageRange } from './pageRange'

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
