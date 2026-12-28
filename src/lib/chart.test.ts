import { describe, expect, it } from 'vitest'
import { dateAxis, valueAxis } from './chart.ts'

const DAY = 24 * 60 * 60 * 1000
const day = (year: number, month: number, date: number, hour = 9) =>
  new Date(year, month, date, hour).getTime()

/** Share of the axis height that the values cover. */
const covered = (values: number[]) => {
  const [low, high] = valueAxis(values).domain
  return (Math.max(...values) - Math.min(...values)) / (high - low)
}

describe('valueAxis', () => {
  it.each([
    [[80, 80.5]],
    [[80, 100]],
    [[12]],
    [[100, 100, 100]],
    [[0, 0]],
    [[1, 30]],
    [[2.2, 1100]],
  ])('holds %j inside round, evenly spaced ticks', (values) => {
    const { domain, ticks } = valueAxis(values)

    expect(domain).toEqual([ticks[0], ticks.at(-1)])
    expect(domain[0]).toBeGreaterThanOrEqual(0)
    expect(domain[0]).toBeLessThanOrEqual(Math.min(...values))
    expect(domain[1]).toBeGreaterThan(Math.max(...values))
    expect(ticks.length).toBeGreaterThanOrEqual(3)
    expect(ticks.length).toBeLessThanOrEqual(7)
    expect(ticks.every(Number.isInteger)).toBe(true)
  })

  it('takes any number of values', () => {
    const values = Array.from({ length: 300_000 }, (_, index) => index % 100)

    expect(valueAxis(values)).toEqual(valueAxis([0, 99]))
  })

  it('keeps a tiny change looking small', () => {
    expect(covered([80, 80.5])).toBeLessThan(0.1)
    expect(covered([10, 11])).toBeLessThan(0.3)
  })

  it('does not start at zero when that would flatten real progress', () => {
    expect(valueAxis([80, 100]).domain[0]).toBeGreaterThan(0)
    expect(covered([80, 100])).toBeGreaterThan(0.4)
  })
})

describe('dateAxis', () => {
  const show = (time: number, year = false) =>
    new Date(time).toLocaleDateString(undefined, {
      day: 'numeric',
      month: 'short',
      year: year ? 'numeric' : undefined,
    })

  it('centres a single session', () => {
    const only = day(2026, 11, 3)
    const axis = dateAxis([only])

    expect(axis.domain).toEqual([only - DAY, only + DAY])
    expect(axis.ticks).toEqual([only])
    expect(axis.label(only)).toBe(show(only))
    expect(axis.anchor(only)).toBe('middle')
  })

  it('labels the ends and the middle of the real time span, growing inwards', () => {
    const [first, last] = [day(2026, 8, 1), day(2026, 8, 21)]
    const axis = dateAxis([first, day(2026, 8, 2), last])

    expect(axis.domain).toEqual([first, last])
    expect(axis.ticks).toEqual([first, (first + last) / 2, last])
    expect(axis.label(first)).toBe(show(first))
    expect(axis.ticks.map(axis.anchor)).toEqual(['start', 'middle', 'end'])
  })

  it('keeps sessions hours apart close together, under one date', () => {
    const [morning, evening] = [day(2026, 11, 3, 8), day(2026, 11, 3, 22)]
    const { domain, ticks } = dateAxis([morning, evening])

    expect(domain[1] - domain[0]).toBe(2 * DAY)
    expect(ticks).toEqual([(morning + evening) / 2])
  })

  it('labels both of two neighbouring days when there is room', () => {
    const [first, last] = [day(2026, 11, 3), day(2026, 11, 4)]
    expect(dateAxis([first, last]).ticks).toEqual([first, last])
  })

  it('uses one label for sessions either side of midnight', () => {
    const [first, last] = [day(2026, 11, 3, 23), day(2026, 11, 4, 1)]
    expect(dateAxis([first, last]).ticks).toEqual([(first + last) / 2])
  })

  it('grows labels near the edges inwards, as with sessions 47 hours apart', () => {
    const [first, last] = [day(2026, 11, 3, 9), day(2026, 11, 5, 8)]
    const axis = dateAxis([first, last])

    expect(axis.ticks).toEqual([first, last])
    expect(axis.ticks.map(axis.anchor)).toEqual(['start', 'end'])
  })

  it('uses one label over New Year when two with years would touch', () => {
    const [first, last] = [day(2025, 11, 31, 20), day(2026, 0, 1, 8)]
    const axis = dateAxis([first, last])

    expect(axis.ticks).toEqual([(first + last) / 2])
    expect(axis.label(axis.ticks[0])).toBe(show(axis.ticks[0], true))
  })

  it('uses one label when two would touch on the 228px axis of a 320px phone', () => {
    // 15 hours apart: two labels with years fit a 375px phone, but not a narrower one.
    const [first, last] = [day(2025, 11, 31, 16), day(2026, 0, 1, 7)]

    expect(dateAxis([first, last]).ticks).toEqual([(first + last) / 2])
  })

  it('shows the year when the sessions cross into another one', () => {
    const [first, last] = [day(2025, 11, 20), day(2026, 0, 10)]
    expect(dateAxis([first, last]).label(first)).toBe(show(first, true))
    expect(dateAxis([first, last]).label(last)).toBe(show(last, true))
  })
})
