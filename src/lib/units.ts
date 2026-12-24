import type { Unit } from '../types.ts'

const LB_PER_KG = 2.20462

/** A stored kg weight in the user's unit, rounded to 1 decimal. */
export function toDisplay(kg: number, unit: Unit): number {
  const value = unit === 'lb' ? kg * LB_PER_KG : kg
  return Math.round(value * 10) / 10
}

/** A weight in the user's unit as kg, unrounded so it displays as typed. */
export function toKg(value: number, unit: Unit): number {
  return unit === 'lb' ? value / LB_PER_KG : value
}

/**
 * A stored kg weight as the text of a weight input. A value typed in this unit
 * shows as typed, up to 2 decimals; a converted one is rounded like toDisplay.
 */
export function toFieldText(kg: number, unit: Unit): string {
  const exact = Math.round((unit === 'lb' ? kg * LB_PER_KG : kg) * 100) / 100
  const wasTyped = Math.abs(toKg(exact, unit) - kg) < 1e-9
  return String(wasTyped ? exact : toDisplay(kg, unit))
}
