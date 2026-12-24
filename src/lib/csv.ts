interface CsvRow {
  date: number
  exercise: string
  set: number
  weightKg: number
  reps: number
}

/** The device's local calendar day as YYYY-MM-DD. */
export function localDay(timestamp: number): string {
  const date = new Date(timestamp)
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${date.getFullYear()}-${month}-${day}`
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
      textField(row.exercise),
      row.set,
      Math.round(row.weightKg * 100) / 100,
      row.reps,
    ].join(','),
  )
  return ['date,exercise,set,weight_kg,reps', ...lines].join('\r\n')
}
