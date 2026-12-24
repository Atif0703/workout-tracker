import { describe, expect, it } from 'vitest'
import { parseSet } from './validate.ts'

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
    '9'.repeat(400),
  ])('rejects weight %j', (weight) => {
    expect(parseSet(weight, '8')).toBeNull()
  })

  it.each(['', '   ', '0', '-1', '8.5', '8,0', '1e2', '0x8', '8reps', 'Infinity', '9'.repeat(400)])(
    'rejects reps %j',
    (reps) => {
      expect(parseSet('60', reps)).toBeNull()
    },
  )
})
