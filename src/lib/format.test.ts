import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { dateLabels, formatSets, formatValue } from './format.ts'

const set = (weightKg: number, reps: number) => ({ weightKg, reps })

describe('formatSets', () => {
  it('sums up equal sets on one line', () => {
    expect(formatSets([set(60, 8), set(60, 8), set(60, 8)], 'kg')).toEqual(['3 × 8 @ 60 kg'])
  })

  it('lists differing sets in order', () => {
    expect(formatSets([set(60, 8), set(62.5, 6)], 'kg')).toEqual(['60 kg × 8', '62.5 kg × 6'])
  })

  it('leaves the weight out of bodyweight sets', () => {
    expect(formatSets([set(0, 12), set(0, 12), set(0, 12)], 'kg')).toEqual(['3 × 12 reps'])
    expect(formatSets([set(0, 12), set(0, 1)], 'kg')).toEqual(['12 reps', '1 rep'])
  })

  it('shows a weight as its field does, with the 2 decimals that were typed', () => {
    expect(formatSets([set(61.25, 8)], 'kg')).toEqual(['1 × 8 @ 61.25 kg'])
  })

  it('shows weights in pounds', () => {
    expect(formatSets([set(60, 8)], 'lb')).toEqual(['1 × 8 @ 132.3 lb'])
    expect(formatSets([set(60, 8), set(62.5, 6)], 'lb')).toEqual([
      '132.3 lb × 8',
      '137.8 lb × 6',
    ])
  })
})

describe('formatValue', () => {
  it('names the unit, or counts reps', () => {
    expect(formatValue(80.5, 'e1rm', 'lb')).toBe('80.5 lb')
    expect(formatValue(12, 'reps', 'lb')).toBe('12 reps')
    expect(formatValue(1, 'reps', 'kg')).toBe('1 rep')
  })
})

describe('dateLabels', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 11, 24))
  })
  afterEach(() => vi.useRealTimers())

  const at = (year: number, month: number, day: number, hour = 9) =>
    new Date(year, month, day, hour).getTime()
  const show = (time: number, options: Intl.DateTimeFormatOptions) =>
    new Date(time).toLocaleDateString(undefined, options)
  const short = { day: 'numeric', month: 'short' } as const

  it('gives day and month, adding the year for other years', () => {
    const [thisYear, lastYear] = [at(2026, 11, 3), at(2025, 11, 3)]
    expect(dateLabels([thisYear, lastYear])).toEqual([
      show(thisYear, short),
      show(lastYear, { ...short, year: 'numeric' }),
    ])
  })

  it('adds the time to days that have more than one', () => {
    const times = [at(2026, 11, 3, 8), at(2026, 11, 3, 18), at(2026, 11, 4)]
    const labels = dateLabels(times)

    expect(new Set(labels).size).toBe(3)
    expect(labels[0]).toContain(':00')
    expect(labels[1]).toContain(':00')
    expect(labels[2]).toBe(show(times[2], short))
  })
})
