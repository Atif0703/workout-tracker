import { describe, expect, it } from 'vitest'
import type { Session, SetEntry } from '../types.ts'
import { bestSet, estimate1RM, progressSeries } from './stats.ts'

function set(weightKg: number, reps: number): SetEntry {
  return { id: 1, workoutId: 1, exerciseId: 1, weightKg, reps, order: 0, done: true }
}

function session(date: number, ...sets: SetEntry[]): Session {
  return { workoutId: date, date, sets }
}

describe('estimate1RM', () => {
  it('returns the weight itself for one rep', () => {
    expect(estimate1RM(100, 1)).toBe(100)
  })

  it('applies the Epley formula above one rep', () => {
    expect(estimate1RM(100, 10)).toBeCloseTo(133.33)
  })

  it('returns 0 for zero or negative reps', () => {
    expect(estimate1RM(100, 0)).toBe(0)
    expect(estimate1RM(100, -3)).toBe(0)
  })
})

describe('bestSet', () => {
  it('returns null when there are no sets', () => {
    expect(bestSet([])).toBeNull()
  })

  it('picks the highest estimated 1RM over the heaviest weight', () => {
    const heavy = set(100, 1)
    const volume = set(90, 8)

    expect(bestSet([heavy, volume])).toBe(volume)
  })

  it('breaks a 1RM tie by more reps', () => {
    const fewer = set(100, 1) // 1RM 100
    const more = set(50, 30) // 1RM 100

    expect(bestSet([fewer, more])).toBe(more)
    expect(bestSet([more, fewer])).toBe(more)
  })

  it('picks the most reps when every set is 0 kg', () => {
    const most = set(0, 15)

    expect(bestSet([set(0, 8), most, set(0, 12)])).toBe(most)
  })
})

describe('progressSeries', () => {
  it('returns no points for no sessions', () => {
    expect(progressSeries([])).toEqual({ metric: 'e1rm', points: [] })
  })

  it('plots the best estimated 1RM per session, oldest first', () => {
    const result = progressSeries([
      session(2000, set(100, 1), set(90, 10)),
      session(1000, set(80, 1)),
    ])

    expect(result).toEqual({
      metric: 'e1rm',
      points: [
        { date: 1000, value: 80 },
        { date: 2000, value: 120 },
      ],
    })
  })

  it('plots the highest reps when every set is 0 kg', () => {
    const result = progressSeries([
      session(2000, set(0, 10), set(0, 14)),
      session(1000, set(0, 9)),
    ])

    expect(result).toEqual({
      metric: 'reps',
      points: [
        { date: 1000, value: 9 },
        { date: 2000, value: 14 },
      ],
    })
  })

  it('leaves sessions without weight out of the estimated 1RM, and counts them', () => {
    const result = progressSeries([
      session(1000, set(0, 12)),
      session(2000, set(10, 1), set(0, 12)),
      session(3000, set(0, 15), set(0, 8)),
    ])

    expect(result).toEqual({ metric: 'e1rm', points: [{ date: 2000, value: 10 }], leftOut: 2 })
  })

  it('skips sessions with no sets', () => {
    expect(progressSeries([session(1000), session(2000, set(50, 1))])).toEqual({
      metric: 'e1rm',
      points: [{ date: 2000, value: 50 }],
    })
    expect(progressSeries([session(1000)])).toEqual({ metric: 'e1rm', points: [] })
  })

  it('does not reorder the input', () => {
    const sessions = [session(2000, set(50, 1)), session(1000, set(40, 1))]

    progressSeries(sessions)

    expect(sessions.map((s) => s.date)).toEqual([2000, 1000])
  })
})
