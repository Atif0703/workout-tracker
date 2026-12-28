// Plain digits with at most one decimal separator: no sign, exponent, hex or grouping.
// At most 2 decimal places, so a grouped "1,000" is not read as 1.
const WEIGHT = /^(\d+([.,]\d{0,2})?|[.,]\d{1,2})$/
const WHOLE_NUMBER = /^\d+$/

/** The most that a set's weight, in the user's unit, and its reps can be: beyond any real one. */
export const MAX_AMOUNT = 9999

/** The most characters that the note of an exercise can have. */
export const MAX_NOTE = 1000

/** A note as it is stored. One longer than its field takes is cut, as no backup could hold it. */
export const trimNote = (text: string) => text.trim().slice(0, MAX_NOTE).trimEnd()

/** Whether this is a number, but more than can be entered. */
export const isTooMuch = (text: string) =>
  WEIGHT.test(text.trim()) && Number(text.trim().replace(',', '.')) > MAX_AMOUNT

/**
 * Parses the text of a set's inputs, or returns null if the set can't be saved.
 * The weight is in whatever unit the user typed. `stored` has the texts of what is stored,
 * which may be from before there was a maximum and stay good.
 */
export function parseSet(
  weight: string,
  reps: string,
  stored?: { weight: string; reps: string },
): { weight: number; reps: number } | null {
  if (weight !== stored?.weight && isTooMuch(weight)) return null
  if (reps !== stored?.reps && isTooMuch(reps)) return null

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

/** Says what is wrong with a text that parseSet does not take, other than an empty one. */
export function whyRefused(field: 'weight' | 'reps', text: string): string {
  if (isTooMuch(text)) return `The most you can enter is ${MAX_AMOUNT}.`
  if (field === 'reps') {
    return WHOLE_NUMBER.test(text.trim())
      ? 'Reps must be at least 1.'
      : 'Type a whole number, such as 8.'
  }
  return /^\d*[.,]\d{3,}$/.test(text.trim())
    ? 'Use at most 2 decimals, such as 77.25.'
    : 'Type a number, such as 77.5.'
}
