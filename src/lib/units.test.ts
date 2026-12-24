import { describe, expect, it } from 'vitest'
import { toDisplay, toFieldText, toKg } from './units.ts'

describe('toKg', () => {
  it('leaves kg values unchanged', () => {
    expect(toKg(62.55, 'kg')).toBe(62.55)
  })

  it('converts lb to kg without rounding', () => {
    expect(toKg(135, 'lb')).toBe(135 / 2.20462)
  })
})

describe('toDisplay', () => {
  it('rounds kg to 1 decimal', () => {
    expect(toDisplay(61.2349, 'kg')).toBe(61.2)
  })

  it('converts kg to lb rounded to 1 decimal', () => {
    expect(toDisplay(100, 'lb')).toBe(220.5)
  })

  it('round-trips a value typed in lb', () => {
    expect(toDisplay(toKg(135, 'lb'), 'lb')).toBe(135)
  })
})

describe('toFieldText', () => {
  it.each([
    [62.25, 'kg', '62.25'],
    [100, 'kg', '100'],
    [0, 'kg', '0'],
    [toKg(135, 'lb'), 'lb', '135'],
    [toKg(62.25, 'lb'), 'lb', '62.25'],
  ] as const)('shows %d as typed in %s', (kg, unit, text) => {
    expect(toFieldText(kg, unit)).toBe(text)
  })

  it('rounds a weight typed in the other unit to 1 decimal', () => {
    expect(toFieldText(60, 'lb')).toBe('132.3')
    expect(toFieldText(toKg(135, 'lb'), 'kg')).toBe('61.2')
  })
})
