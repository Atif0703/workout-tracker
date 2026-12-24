// Plain digits with at most one decimal separator: no sign, exponent, hex or grouping.
// At most 2 decimal places, so a grouped "1,000" is not read as 1.
const WEIGHT = /^(\d+([.,]\d{0,2})?|[.,]\d{1,2})$/
const WHOLE_NUMBER = /^\d+$/

/**
 * Parses the text of a set's inputs, or returns null if the set can't be saved.
 * The weight is in whatever unit the user typed.
 */
export function parseSet(weight: string, reps: string): { weight: number; reps: number } | null {
  const weightText = weight.trim()
  const repsText = reps.trim()
  if (!WEIGHT.test(weightText) || !WHOLE_NUMBER.test(repsText)) return null

  const parsed = { weight: Number(weightText.replace(',', '.')), reps: Number(repsText) }
  // Very long digit strings overflow to Infinity.
  if (!Number.isFinite(parsed.weight) || !Number.isSafeInteger(parsed.reps) || parsed.reps < 1) {
    return null
  }
  return parsed
}
