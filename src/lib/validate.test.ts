import { describe, expect, it } from 'vitest'
import { isTooMuch, MAX_AMOUNT, parseSet } from './validate.ts'

describe('parseSet', () => {
  it.each([
    ['60', '8', 60, 8],
    ['0', '12', 0, 12],
    ['62.5', '8', 62.5, 8],
    ['62,5', '8', 62.5, 8],
    [' 60 ', ' 8 ', 60, 8],
    ['.5', '1', 0.5, 1],
    ['60.', '1', 60, 1],
    ['62.25', '8', 62.25, 8],
    ['.25', '8', 0.25, 8],
    ['9999', '9999', 9999, 9999],
  ])('accepts weight %j and reps %j', (weight, reps, expectedWeight, expectedReps) => {
    expect(parseSet(weight, reps)).toEqual({ weight: expectedWeight, reps: expectedReps })
  })

  it.each([
    '',
    '   ',
    '.',
    '-5',
    '-0',
    'abc',
    'NaN',
    'Infinity',
    '1e3',
    '0x10',
    '1,000',
    '62.125',
    '.125',
    '1,000.5',
    '1.000,5',
    '1 000',
    '60kg',
    '9999.01',
    '10000',
    '9'.repeat(400),
  ])('rejects weight %j', (weight) => {
    expect(parseSet(weight, '8')).toBeNull()
  })

  it.each(['', '   ', '0', '-1', '8.5', '8,0', '1e2', '0x8', '8reps', 'Infinity', '10000', '9'.repeat(400)])(
    'rejects reps %j',
    (reps) => {
      expect(parseSet('60', reps)).toBeNull()
    },
  )

  it('accepts what was stored before there was a limit', () => {
    const stored = { weight: '123456', reps: '20000' }

    expect(parseSet('123456', '20000', stored)).toEqual({ weight: 123456, reps: 20000 })
    expect(parseSet('123456', '5', stored)).toEqual({ weight: 123456, reps: 5 })
    expect(parseSet('123457', '20000', stored)).toBeNull()
    expect(parseSet('123456', '20001', stored)).toBeNull()
  })
})

describe('isTooMuch', () => {
  it.each([String(MAX_AMOUNT + 1), '9999,5', ' 10000 ', '9'.repeat(400)])('is so for %j', (text) => {
    expect(isTooMuch(text)).toBe(true)
  })

  it.each([String(MAX_AMOUNT), '', '-10000', '1e9', '0x9999', 'lots'])('is not for %j', (text) => {
    expect(isTooMuch(text)).toBe(false)
  })
})
