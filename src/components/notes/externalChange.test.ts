import { describe, expect, it } from 'vitest'
import { decideExternalChange } from './externalChange'

const base = { dbUpdatedAt: 200, knownUpdatedAt: 100, differs: true, hasPending: false }

describe('decideExternalChange', () => {
  it('ignores our own or older writes', () => {
    expect(decideExternalChange({ ...base, dbUpdatedAt: 100 })).toBe('ignore')
    expect(decideExternalChange({ ...base, dbUpdatedAt: 50 })).toBe('ignore')
  })
  it('ignores newer rows whose content is unchanged', () => {
    expect(decideExternalChange({ ...base, differs: false })).toBe('ignore')
  })
  it('reloads when there are no pending edits', () => {
    expect(decideExternalChange(base)).toBe('reload')
  })
  it('reports a conflict when local edits are pending', () => {
    expect(decideExternalChange({ ...base, hasPending: true })).toBe('conflict')
  })
})
