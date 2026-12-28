import { describe, expect, it } from 'vitest'
import { compareParts, compareSets } from './compare.ts'
import { toKg } from './units.ts'

const kg = (weightKg: number, reps: number) => ({ weightKg, reps })
const lb = (weight: number, reps: number) => ({ weightKg: toKg(weight, 'lb'), reps })

describe('compareSets', () => {
  it.each([
    [kg(102.5, 5), kg(100, 5), '+2.5 kg'],
    [kg(100, 6), kg(100, 5), '+1 rep'],
    [kg(100, 7), kg(100, 5), '+2 reps'],
    [kg(100, 4), kg(100, 5), '−1 rep'],
    [kg(97.5, 7), kg(100, 5), '−2.5 kg, +2 reps'],
    [kg(105, 3), kg(100, 5), '+5 kg, −2 reps'],
    [kg(100, 5), kg(100, 5), 'Same as last time'],
    [kg(62.5, 5), kg(61.25, 5), '+1.25 kg'],
    [kg(62.3, 5), kg(62.2, 5), '+0.1 kg'],
  ])('compares %j with %j in kg', (now, before, text) => {
    expect(compareSets(now, before, 'kg')).toBe(text)
  })

  it.each([
    [lb(230, 5), lb(225, 5), '+5 lb'],
    [lb(222.5, 6), lb(225, 5), '−2.5 lb, +1 rep'],
    [lb(225, 5), lb(225, 5), 'Same as last time'],
    // Stored in kg: shown as 226 and 220.5.
    [kg(102.5, 5), kg(100, 5), '+5.5 lb'],
  ])('compares %j with %j in lb', (now, before, text) => {
    expect(compareSets(now, before, 'lb')).toBe(text)
  })

  it('goes by what is shown, so it has no rounding noise', () => {
    // 100 kg shows as 220.5 lb.
    expect(compareSets(lb(220.5, 5), kg(100, 5), 'lb')).toBe('Same as last time')
    // 135 lb shows as 61.2 kg.
    expect(compareSets(kg(61.2, 5), lb(135, 5), 'kg')).toBe('Same as last time')
    for (let weight = 0; weight <= 500; weight += 0.25) {
      const text = compareSets(lb(weight + 2.5, 5), lb(weight, 5), 'lb')
      expect(text).toBe('+2.5 lb')
    }
  })

  it.each(['kg', 'lb'] as const)('compares only reps without weight, in %s', (unit) => {
    expect(compareSets(kg(0, 12), kg(0, 10), unit)).toBe('+2 reps')
    expect(compareSets(kg(0, 9), kg(0, 10), unit)).toBe('−1 rep')
    expect(compareSets(kg(0, 10), kg(0, 10), unit)).toBe('Same as last time')
  })

  it('says when weight was added to a bodyweight set', () => {
    expect(compareSets(kg(10, 8), kg(0, 8), 'kg')).toBe('+10 kg')
  })

  it('is null without a set to compare with', () => {
    expect(compareSets(kg(100, 5), undefined, 'kg')).toBeNull()
  })
})

describe('compareParts', () => {
  it('has the weight and the reps apart, null where they are the same', () => {
    expect(compareParts(kg(102.5, 4), kg(100, 5), 'kg')).toEqual({ weight: '+2.5 kg', reps: '−1 rep' })
    expect(compareParts(kg(100, 5), kg(100, 5), 'kg')).toEqual({ weight: null, reps: null })
  })
})
