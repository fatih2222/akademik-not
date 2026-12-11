import { describe, expect, it } from 'vitest'
import { isHardwareKey } from './hardwareKeyboard'

const k = (key: string, mods: Partial<{ ctrlKey: boolean; metaKey: boolean; altKey: boolean }> = {}) => ({
  key,
  ctrlKey: false,
  metaKey: false,
  altKey: false,
  ...mods,
})

describe('isHardwareKey', () => {
  it('accepts keys only a physical keyboard sends', () => {
    expect(isHardwareKey(k('Tab'))).toBe(true)
    expect(isHardwareKey(k('ArrowDown'))).toBe(true)
    expect(isHardwareKey(k('k', { ctrlKey: true }))).toBe(true)
  })
  it('ignores what on-screen keyboards send', () => {
    expect(isHardwareKey(k('Unidentified'))).toBe(false)
    expect(isHardwareKey(k('a'))).toBe(false)
    expect(isHardwareKey(k('Enter'))).toBe(false)
    expect(isHardwareKey(k('Backspace'))).toBe(false)
  })
})
