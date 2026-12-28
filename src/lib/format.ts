import type { SetEntry, Unit } from '../types.ts'
import type { progressSeries } from './stats.ts'
import { toFieldText } from './units.ts'

type Metric = ReturnType<typeof progressSeries>['metric']

/** A progress value already in the user's unit, such as "80.5 kg" or "12 reps". */
export function formatValue(value: number, metric: Metric, unit: Unit): string {
  if (metric === 'e1rm') return `${value} ${unit}`
  return `${value} ${value === 1 ? 'rep' : 'reps'}`
}

/** A session's sets: one line when they are all alike, otherwise a line per set. */
export function formatSets(sets: Pick<SetEntry, 'weightKg' | 'reps'>[], unit: Unit): string[] {
  const shown = sets.map(({ weightKg, reps }) => ({ weight: toFieldText(weightKg, unit), reps }))
  const [first] = shown
  const reps = (count: number) => formatValue(count, 'reps', unit)

  if (shown.every((set) => set.weight === first.weight && set.reps === first.reps)) {
    return first.weight === '0'
      ? [`${shown.length} × ${reps(first.reps)}`]
      : [`${shown.length} × ${first.reps} @ ${first.weight} ${unit}`]
  }
  return shown.map((set) =>
    set.weight === '0' ? reps(set.reps) : `${set.weight} ${unit} × ${set.reps}`,
  )
}

/**
 * A date for each session, in the same order. The year appears when it isn't this
 * one, and the time when another session shares the day.
 */
export function dateLabels(dates: number[]): string[] {
  const thisYear = new Date().getFullYear()
  const days = dates.map((time) => new Date(time).toDateString())

  return dates.map((time, index) => {
    const date = new Date(time)
    const options: Intl.DateTimeFormatOptions = {
      day: 'numeric',
      month: 'short',
      year: date.getFullYear() === thisYear ? undefined : 'numeric',
    }
    const sharesDay = days.indexOf(days[index]) !== days.lastIndexOf(days[index])
    return sharesDay
      ? date.toLocaleString(undefined, { ...options, hour: 'numeric', minute: '2-digit' })
      : date.toLocaleDateString(undefined, options)
  })
}

/** The device's local calendar day as YYYY-MM-DD. */
export function localDay(timestamp: number): string {
  const date = new Date(timestamp)
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${date.getFullYear()}-${month}-${day}`
}

/** A date with its weekday, such as "Wed 23 Dec". The year appears when it isn't this one. */
export function dayLabel(timestamp: number): string {
  const date = new Date(timestamp)
  return date.toLocaleDateString(undefined, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: date.getFullYear() === new Date().getFullYear() ? undefined : 'numeric',
  })
}
