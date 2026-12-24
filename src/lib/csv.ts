import { localDay } from './format.ts'

interface CsvRow {
  /** When the workout started. */
  date: number
  exercise: string
  set: number
  weightKg: number
  reps: number
}

/** The device's local time of day as HH:MM:SS. */
function localTime(timestamp: number): string {
  const date = new Date(timestamp)
  return [date.getHours(), date.getMinutes(), date.getSeconds()]
    .map((part) => String(part).padStart(2, '0'))
    .join(':')
}

/** A user-typed value as a CSV field that a spreadsheet won't run as a formula. */
function textField(text: string): string {
  const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text
  return /[,"\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe
}

export function toCsv(rows: CsvRow[]): string {
  const lines = rows.map((row) =>
    [
      localDay(row.date),
      localTime(row.date),
      textField(row.exercise),
      row.set,
      Math.round(row.weightKg * 100) / 100,
      row.reps,
    ].join(','),
  )
  return ['date,start_time,exercise,set,weight_kg,reps', ...lines].join('\r\n')
}
