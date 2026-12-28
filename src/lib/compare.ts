import type { SetEntry, Unit } from '../types.ts'
import { toFieldText } from './units.ts'

/** The text for two equal sets. */
export const SAME = 'Same as last time'

type Amounts = Pick<SetEntry, 'weightKg' | 'reps'>

/** With its sign: a real minus, which is as wide as the plus and is read out as one. */
const signed = (difference: number, unit: string) =>
  `${difference > 0 ? '+' : '−'}${Math.abs(difference)} ${unit}`

/**
 * How a set differs from an earlier one, such as "+2.5 kg" and "−1 rep". Null for what is the
 * same. Compares the weights as they are shown, so that rounding makes no difference.
 */
export function compareParts(now: Amounts, before: Amounts, unit: Unit) {
  const shown = ({ weightKg }: Amounts) => Number(toFieldText(weightKg, unit))
  // Subtracting decimals leaves traces, such as 0.0999.
  const weight = Math.round((shown(now) - shown(before)) * 100) / 100
  const reps = now.reps - before.reps
  return {
    weight: weight === 0 ? null : signed(weight, unit),
    reps: reps === 0 ? null : signed(reps, Math.abs(reps) === 1 ? 'rep' : 'reps'),
  }
}

/** The whole difference as text. Null if there is no earlier set. */
export function compareSets(now: Amounts, before: Amounts | undefined, unit: Unit): string | null {
  if (!before) return null
  const { weight, reps } = compareParts(now, before, unit)
  return [weight, reps].filter((part) => part !== null).join(', ') || SAME
}
