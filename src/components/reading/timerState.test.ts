import { describe, expect, it } from 'vitest'
import { elapsedMs, formatClock, pauseTimer, resumeTimer, startTimer } from './timerState'

describe('timer state', () => {
  it('excludes paused time', () => {
    let t = startTimer('s', 5, 1000)
    expect(elapsedMs(t, 4000)).toBe(3000)
    t = pauseTimer(t, 4000)
    expect(elapsedMs(t, 99000)).toBe(3000)
    t = resumeTimer(t, 100000)
    expect(elapsedMs(t, 102000)).toBe(5000)
  })
  it('formats the clock', () => {
    expect(formatClock(65000)).toBe('01:05')
    expect(formatClock(3725000)).toBe('1:02:05')
  })
})
