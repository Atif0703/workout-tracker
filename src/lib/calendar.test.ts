import { afterEach, describe, expect, it, vi } from 'vitest'
import { firstWeekday, monthGrid } from './calendar.ts'
import { localDay } from './format.ts'

const TZ = process.env.TZ
afterEach(() => {
  process.env.TZ = TZ
  vi.restoreAllMocks()
})

const days = (grid: (string | null)[][]) => grid.flat().filter((day) => day !== null)

describe('monthGrid', () => {
  it('lays out a month in weeks', () => {
    // December 2026 starts on a Tuesday.
    const grid = monthGrid(2026, 11, 1)

    expect(grid).toHaveLength(5)
    expect(grid[0]).toEqual([
      null,
      '2026-12-01',
      '2026-12-02',
      '2026-12-03',
      '2026-12-04',
      '2026-12-05',
      '2026-12-06',
    ])
    expect(grid[4]).toEqual(['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', null, null, null])
  })

  // 2026 has a month that starts on each day of the week.
  it.each([
    ['Sunday', 1, 0],
    ['Monday', 5, 1],
    ['Tuesday', 8, 2],
    ['Wednesday', 3, 3],
    ['Thursday', 0, 4],
    ['Friday', 4, 5],
    ['Saturday', 7, 6],
  ])('puts the first under its weekday when that is a %s', (_, month, weekday) => {
    for (let firstDay = 0; firstDay < 7; firstDay++) {
      const grid = monthGrid(2026, month, firstDay)

      expect(grid[0].findIndex((day) => day !== null)).toBe((weekday - firstDay + 7) % 7)
      expect(grid.every((week) => week.length === 7)).toBe(true)
      // No week is empty.
      expect(grid.every((week) => week.some((day) => day !== null))).toBe(true)
    }
  })

  it.each([
    [2028, 1, 29],
    [2026, 1, 28],
    [2000, 1, 29],
    [2100, 1, 28],
    [2026, 3, 30],
    [2026, 11, 31],
  ])('has every day of %i, month %i, once', (year, month, count) => {
    const start = `${year}-${String(month + 1).padStart(2, '0')}-`

    expect(days(monthGrid(year, month, 0))).toEqual(
      Array.from({ length: count }, (_, index) => start + String(index + 1).padStart(2, '0')),
    )
  })

  it('needs only four weeks for a February that fits them', () => {
    // It starts on a Sunday.
    expect(monthGrid(2026, 1, 0)).toHaveLength(4)
  })

  // Clocks change on a day of each of these months; in Santiago and Beirut at midnight.
  it.each([
    ['America/New_York', 2026, 2],
    ['America/New_York', 2027, 10],
    ['Europe/London', 2026, 2],
    ['Europe/London', 2026, 9],
    ['America/Santiago', 2026, 8],
    ['Asia/Beirut', 2026, 2],
    ['Australia/Lord_Howe', 2026, 3],
  ])('has the local day of every hour in %s, %i, month %i', (zone, year, month) => {
    process.env.TZ = zone
    // Otherwise the zone was not taken over, and this would test nothing.
    const offsets = [0, 1].map((later) => new Date(year, month + later, 1, 3).getTimezoneOffset())
    expect(offsets[0]).not.toBe(offsets[1])

    const seen = new Set<string>()
    const end = new Date(year, month + 1, 1).getTime()
    for (let time = new Date(year, month, 1).getTime(); time < end; time += 30 * 60_000) {
      seen.add(localDay(time))
    }

    const grid = monthGrid(year, month, 1)
    expect(days(grid)).toEqual([...seen])
    for (const week of grid) {
      for (const [column, day] of week.entries()) {
        if (day) expect((new Date(`${day}T12:00`).getDay() + 6) % 7).toBe(column)
      }
    }
  })
})

describe('firstWeekday', () => {
  it.each([
    ['en-US', 0],
    ['en-GB', 1],
    ['ar-EG', 6],
  ])('is that of %s', (locale, day) => {
    expect(firstWeekday(locale)).toBe(day)
  })

  it('is Monday where the browser does not know', () => {
    vi.spyOn(Intl, 'Locale').mockImplementation(function () {
      return {} as Intl.Locale
    } as never)

    expect(firstWeekday('en-US')).toBe(1)
  })
})
