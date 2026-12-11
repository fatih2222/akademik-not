import { describe, expect, it } from 'vitest'
import { resumeProgress } from './resume'

describe('resumeProgress', () => {
  it('prefers saved progress over the stale URL page', () => {
    expect(resumeProgress(80, 1, 200)).toEqual({ page: 80, percent: 40 })
  })
  it('falls back to the URL page and clamps to the total', () => {
    expect(resumeProgress(undefined, 5, 100)).toEqual({ page: 5, percent: 5 })
    expect(resumeProgress(500, undefined, 100)).toEqual({ page: 100, percent: 100 })
  })
  it('has no percent without a total', () => {
    expect(resumeProgress(undefined, undefined, undefined)).toEqual({ page: undefined, percent: null })
  })
})
