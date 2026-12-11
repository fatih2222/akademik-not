import { describe, expect, it } from 'vitest'
import { isQuotaError } from './storageFull'

describe('isQuotaError', () => {
  it('detects direct and wrapped quota errors', () => {
    expect(isQuotaError({ name: 'QuotaExceededError' })).toBe(true)
    expect(isQuotaError({ name: 'AbortError', inner: { name: 'QuotaExceededError' } })).toBe(true)
    expect(isQuotaError(new Error('x'))).toBe(false)
    expect(isQuotaError(null)).toBe(false)
  })
})
