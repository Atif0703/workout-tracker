import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useLocalDay } from './useLocalDay.ts'

const TZ = process.env.TZ
const SECOND = 1000
const MINUTE = 60 * SECOND

beforeEach(() => vi.useFakeTimers())
afterEach(() => {
  process.env.TZ = TZ
  vi.useRealTimers()
})

const pass = (time: number) => act(() => vi.advanceTimersByTime(time))

describe('useLocalDay', () => {
  it.each([
    ['Asia/Kolkata', [2026, 11, 31], '2026-12-31', '2027-01-01'],
    // Days of 23 and 25 hours.
    ['America/New_York', [2026, 2, 8], '2026-03-08', '2026-03-09'],
    ['America/New_York', [2026, 10, 1], '2026-11-01', '2026-11-02'],
    // The next day starts at 1:00.
    ['America/Santiago', [2026, 8, 5], '2026-09-05', '2026-09-06'],
    // The last hour of the day comes twice.
    ['America/Santiago', [2026, 3, 4], '2026-04-04', '2026-04-05'],
  ] as const)('changes at midnight in %s, %j', (zone, [year, month, date], day, next) => {
    process.env.TZ = zone
    const midnight = new Date(year, month, date + 1).getTime()
    vi.setSystemTime(new Date(year, month, date, 0, 30))
    const { result } = renderHook(useLocalDay)

    pass(midnight - Date.now() - SECOND)
    expect(result.current).toBe(day)
    pass(2 * SECOND)
    expect(result.current).toBe(next)
  })

  it('changes again on the days after', () => {
    vi.setSystemTime(new Date(2026, 11, 30, 23, 59))
    const { result } = renderHook(useLocalDay)

    pass(2 * MINUTE)
    expect(result.current).toBe('2026-12-31')
    pass(24 * 60 * MINUTE)
    expect(result.current).toBe('2027-01-01')
  })

  it('notices within a minute of waking from sleep, when timers stood still', () => {
    vi.setSystemTime(new Date(2026, 11, 28, 12))
    const { result } = renderHook(useLocalDay)

    // The clock goes on, the timers don't.
    vi.setSystemTime(new Date(2026, 11, 29, 7))
    pass(MINUTE)

    expect(result.current).toBe('2026-12-29')
  })

  it('leaves no timer behind', () => {
    const { unmount } = renderHook(useLocalDay)
    unmount()

    expect(vi.getTimerCount()).toBe(0)
  })
})
