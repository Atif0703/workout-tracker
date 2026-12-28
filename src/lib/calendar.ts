/** Months counted from the year 0, so that they can be compared and stepped through. */
export const toMonth = (year: number, month: number) => year * 12 + month

/** The month of a local day given as YYYY-MM-DD. */
export function monthOf(day: string): number {
  const [year, month] = day.split('-').map(Number)
  return toMonth(year, month - 1)
}

/**
 * The weeks of a month, `month` from 0 as in Date: rows of seven local days as YYYY-MM-DD,
 * null outside the month. `firstDay` is the weekday of the first column, from 0 for Sunday.
 */
export function monthGrid(year: number, month: number, firstDay: number): (string | null)[][] {
  // In UTC, where every day has 24 hours and a midnight: the calendar is the same everywhere.
  const length = new Date(Date.UTC(year, month + 1, 0)).getUTCDate()
  const before = (new Date(Date.UTC(year, month, 1)).getUTCDay() - firstDay + 7) % 7
  const start = `${year}-${String(month + 1).padStart(2, '0')}-`

  return Array.from({ length: Math.ceil((before + length) / 7) }, (_, week) =>
    Array.from({ length: 7 }, (_, column) => {
      const day = week * 7 + column - before + 1
      return day >= 1 && day <= length ? start + String(day).padStart(2, '0') : null
    }),
  )
}

interface WeekInfo {
  /** From 1 for Monday to 7 for Sunday. */
  firstDay: number
}

/** The weekday that weeks start on, from 0 for Sunday. Monday where the browser can't tell. */
export function firstWeekday(locale = new Intl.DateTimeFormat().resolvedOptions().locale): number {
  // Browsers have it as a method, a property or not at all.
  const known = new Intl.Locale(locale) as { getWeekInfo?(): WeekInfo; weekInfo?: WeekInfo }
  return ((known.getWeekInfo?.() ?? known.weekInfo)?.firstDay ?? 1) % 7
}
