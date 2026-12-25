// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'
import { readLastOpened, trackLocation } from './lastOpened'

beforeEach(() => {
  localStorage.clear()
})

describe('trackLocation', () => {
  it('does not record page 1 when opening a PDF without ?page=', () => {
    trackLocation('/pdf/f', '')
    expect(readLastOpened().pdf?.fileId).toBe('f')
    expect(readLastOpened().pdf?.page).toBeUndefined()
  })

  it('remembers an explicit ?page= and keeps it when returning without one', () => {
    trackLocation('/pdf/f', '?page=42')
    expect(readLastOpened().pdf?.page).toBe(42)
    trackLocation('/pdf/f', '')
    expect(readLastOpened().pdf?.page).toBe(42)
  })
})
