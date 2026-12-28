import { liveQuery } from 'dexie'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { parseBackup } from '../lib/backup.ts'
import { toCsv } from '../lib/csv.ts'
import { MAX_NOTE } from '../lib/validate.ts'
import type { SetEntry } from '../types.ts'
import { db } from './db.ts'
import * as repo from './repo.ts'

beforeEach(async () => {
  await db.delete()
  await db.open()
})

afterEach(() => {
  vi.restoreAllMocks()
})

async function exerciseId(name: string) {
  const found = (await repo.listExercises()).find((exercise) => exercise.name === name)
  if (!found) throw new Error(`No exercise named ${name}`)
  return found.id
}

function startWorkoutAt(time: number) {
  vi.spyOn(Date, 'now').mockReturnValue(time)
  return repo.startWorkout()
}

async function logSet(workoutId: number, exercise: number, weightKg: number, reps: number, done = true) {
  const id = await repo.addSet(workoutId, exercise)
  await repo.updateSet(id, { weightKg, reps, done })
  return id
}

/** A finished workout started at `time`, with one done set per [weightKg, reps]. */
async function finishedWorkout(time: number, exercise: number, sets: [number, number][]) {
  const workoutId = await startWorkoutAt(time)
  for (const [weightKg, reps] of sets) await logSet(workoutId, exercise, weightKg, reps)
  await repo.finishWorkout(workoutId)
  return workoutId
}

function values(sets: SetEntry[]) {
  return sets.map(({ exerciseId, weightKg, reps, done }) => ({ exerciseId, weightKg, reps, done }))
}

describe('built-in exercises', () => {
  it('seeds about 30 lifts, including the main ones, none marked custom', async () => {
    const exercises = await repo.listExercises()
    const names = exercises.map((exercise) => exercise.name)

    expect(exercises.length).toBeGreaterThanOrEqual(25)
    expect(exercises.length).toBeLessThanOrEqual(35)
    expect(names).toEqual(
      expect.arrayContaining([
        'Bench Press',
        'Squat',
        'Deadlift',
        'Overhead Press',
        'Barbell Row',
        'Pull-up',
      ]),
    )
    expect(new Set(names.map((name) => name.toLowerCase())).size).toBe(names.length)
    expect(exercises.every((exercise) => exercise.custom === false)).toBe(true)
  })

  it('does not seed again when the database is reopened', async () => {
    const before = await repo.listExercises()

    db.close()
    await db.open()

    expect(await repo.listExercises()).toEqual(before)
  })
})

describe('exercises', () => {
  it('lists alphabetically, ignoring case', async () => {
    await repo.addExercise('zercher squat')
    await repo.addExercise('ab wheel')

    const names = (await repo.listExercises()).map((exercise) => exercise.name)

    expect(names[0]).toBe('ab wheel')
    expect(names.at(-1)).toBe('zercher squat')
  })

  it('adds a custom exercise with the name trimmed', async () => {
    const id = await repo.addExercise('  Sled Push  ')

    expect(await repo.getExercise(id)).toEqual({ id, name: 'Sled Push', custom: true })
  })

  it('returns undefined for an unknown exercise', async () => {
    expect(await repo.getExercise(9999)).toBeUndefined()
  })

  it.each(['', '   '])('rejects the blank name %j', async (name) => {
    await expect(repo.addExercise(name)).rejects.toThrow(new Error('Enter a name'))
  })

  it('rejects a name that differs only in case and spacing', async () => {
    const before = await repo.listExercises()

    await expect(repo.addExercise('  bench PRESS ')).rejects.toThrow(
      new Error('That exercise already exists'),
    )
    expect(await repo.listExercises()).toEqual(before)
  })
})

describe('workouts', () => {
  it('starts an unfinished workout', async () => {
    const id = await startWorkoutAt(1000)

    expect(await repo.getActiveWorkout()).toEqual({ id, startedAt: 1000, finishedAt: null })
    expect(await repo.getWorkout(id)).toEqual({ id, startedAt: 1000, finishedAt: null })
  })

  it('has no active workout to begin with', async () => {
    expect(await repo.getActiveWorkout()).toBeUndefined()
  })

  it('returns the active workout when one exists', async () => {
    const first = await repo.startWorkout()

    expect(await repo.startWorkout()).toBe(first)
  })

  it('creates one workout for two simultaneous starts', async () => {
    const [first, second] = await Promise.all([repo.startWorkout(), repo.startWorkout()])

    expect(second).toBe(first)
    expect(await db.workouts.count()).toBe(1)
  })

  it('finishes by removing sets that are not done', async () => {
    const squat = await exerciseId('Squat')
    const id = await startWorkoutAt(1000)
    const done = await logSet(id, squat, 100, 5)
    await logSet(id, squat, 100, 5, false)
    vi.spyOn(Date, 'now').mockReturnValue(2000)

    await repo.finishWorkout(id)

    expect((await repo.getWorkoutSets(id)).map((set) => set.id)).toEqual([done])
    expect(await repo.getWorkout(id)).toEqual({ id, startedAt: 1000, finishedAt: 2000 })
    expect(await repo.getActiveWorkout()).toBeUndefined()
  })

  it('deletes a workout finished with no done sets', async () => {
    const id = await repo.startWorkout()
    await repo.addExerciseToWorkout(id, await exerciseId('Squat'))

    await repo.finishWorkout(id)

    expect(await repo.getWorkout(id)).toBeUndefined()
    expect(await db.sets.count()).toBe(0)
  })

  it('changes nothing when the workout is already finished', async () => {
    const squat = await exerciseId('Squat')
    const id = await finishedWorkout(1000, squat, [[100, 5]])
    await repo.addSet(id, squat)
    const workout = await repo.getWorkout(id)
    const sets = await repo.getWorkoutSets(id)
    vi.spyOn(Date, 'now').mockReturnValue(5000)

    await repo.finishWorkout(id)

    expect(await repo.getWorkout(id)).toEqual(workout)
    expect(await repo.getWorkoutSets(id)).toEqual(sets)
  })

  it('deletes a workout along with its sets only', async () => {
    const squat = await exerciseId('Squat')
    const kept = await finishedWorkout(1000, squat, [[100, 5]])
    const removed = await finishedWorkout(2000, squat, [[110, 5]])

    await repo.deleteWorkout(removed)

    expect(await repo.getWorkout(removed)).toBeUndefined()
    expect(await repo.getWorkoutSets(removed)).toEqual([])
    expect(await repo.getWorkoutSets(kept)).toHaveLength(1)
  })

  it('lists finished workouts, newest start first', async () => {
    const squat = await exerciseId('Squat')
    const newer = await finishedWorkout(2000, squat, [[100, 5]])
    const older = await finishedWorkout(1000, squat, [[100, 5]])
    await startWorkoutAt(3000)

    expect((await repo.listFinishedWorkouts()).map((workout) => workout.id)).toEqual([newer, older])
  })

  it('notifies a live query when the active workout changes', async () => {
    const seen: (number | undefined)[] = []
    const subscription = liveQuery(() => repo.getActiveWorkout()).subscribe((workout) =>
      seen.push(workout?.id),
    )
    await vi.waitFor(() => expect(seen).toEqual([undefined]))

    const id = await repo.startWorkout()

    await vi.waitFor(() => expect(seen).toEqual([undefined, id]))
    subscription.unsubscribe()
  })
})

describe('sets', () => {
  it('adds a blank set when there is nothing to copy', async () => {
    const squat = await exerciseId('Squat')
    const workoutId = await repo.startWorkout()

    const id = await repo.addSet(workoutId, squat)

    expect(await repo.getWorkoutSets(workoutId)).toEqual([
      { id, workoutId, exerciseId: squat, weightKg: 0, reps: 0, order: expect.any(Number), done: false },
    ])
  })

  it('copies the previous set of the same exercise as not done', async () => {
    const squat = await exerciseId('Squat')
    const bench = await exerciseId('Bench Press')
    const workoutId = await repo.startWorkout()
    await logSet(workoutId, squat, 100, 5)
    await logSet(workoutId, squat, 105, 3)
    await logSet(workoutId, bench, 60, 8)

    const id = await repo.addSet(workoutId, squat)

    const added = (await repo.getWorkoutSets(workoutId)).at(-1)
    expect(added).toMatchObject({ id, exerciseId: squat, weightKg: 105, reps: 3, done: false })
  })

  it('does not copy a set from another workout', async () => {
    const squat = await exerciseId('Squat')
    await finishedWorkout(1000, squat, [[100, 5]])
    const workoutId = await startWorkoutAt(2000)

    await repo.addSet(workoutId, squat)

    expect(values(await repo.getWorkoutSets(workoutId))).toEqual([
      { exerciseId: squat, weightKg: 0, reps: 0, done: false },
    ])
  })

  it('orders sets by creation across the whole workout', async () => {
    const squat = await exerciseId('Squat')
    const bench = await exerciseId('Bench Press')
    const workoutId = await repo.startWorkout()
    const created = [
      await repo.addSet(workoutId, squat),
      await repo.addSet(workoutId, bench),
      await repo.addSet(workoutId, squat),
    ]

    const sets = await repo.getWorkoutSets(workoutId)

    expect(sets.map((set) => set.id)).toEqual(created)
    expect(sets[0].order).toBeLessThan(sets[1].order)
    expect(sets[1].order).toBeLessThan(sets[2].order)
  })

  it('gives simultaneously added sets different order values', async () => {
    const squat = await exerciseId('Squat')
    const workoutId = await repo.startWorkout()

    await Promise.all([repo.addSet(workoutId, squat), repo.addSet(workoutId, squat)])

    const [first, second] = await repo.getWorkoutSets(workoutId)
    expect(second.order).toBeGreaterThan(first.order)
  })

  it('updates only the patched fields', async () => {
    const squat = await exerciseId('Squat')
    const workoutId = await repo.startWorkout()
    const id = await logSet(workoutId, squat, 100, 5, false)

    await repo.updateSet(id, { done: true })

    expect((await repo.getWorkoutSets(workoutId))[0]).toMatchObject({
      weightKg: 100,
      reps: 5,
      done: true,
    })
  })

  it('deletes one set', async () => {
    const squat = await exerciseId('Squat')
    const workoutId = await repo.startWorkout()
    const first = await repo.addSet(workoutId, squat)
    const second = await repo.addSet(workoutId, squat)

    await repo.deleteSet(first)

    expect((await repo.getWorkoutSets(workoutId)).map((set) => set.id)).toEqual([second])
  })
})

describe('removing sets between other exercises', () => {
  // Creation order: squat, bench, squat, bench, squat. Weights label the sets.
  async function interleaved(doneWeights: number[] = []) {
    const squat = await exerciseId('Squat')
    const bench = await exerciseId('Bench Press')
    const workoutId = await repo.startWorkout()
    const ids: number[] = []
    for (const [exercise, weight] of [
      [squat, 100],
      [bench, 60],
      [squat, 105],
      [bench, 65],
      [squat, 110],
    ]) {
      ids.push(await logSet(workoutId, exercise, weight, 5, doneWeights.includes(weight)))
    }
    return { workoutId, ids, squat, bench }
  }

  async function layout(workoutId: number) {
    return (await repo.getWorkoutSets(workoutId)).map((set) => [set.weightKg, set.order])
  }

  it('moves later sets of the same exercise into the freed slot on delete', async () => {
    const { workoutId, ids } = await interleaved()

    await repo.deleteSet(ids[0])

    expect(await layout(workoutId)).toEqual([
      [105, 1],
      [60, 2],
      [110, 3],
      [65, 4],
    ])
  })

  it('leaves earlier sets where they are on delete', async () => {
    const { workoutId, ids } = await interleaved()

    await repo.deleteSet(ids[2])

    expect(await layout(workoutId)).toEqual([
      [100, 1],
      [60, 2],
      [110, 3],
      [65, 4],
    ])
  })

  it('keeps exercise positions when finishing removes sets not done', async () => {
    const { workoutId } = await interleaved([65, 105, 110])

    await repo.finishWorkout(workoutId)

    expect(await layout(workoutId)).toEqual([
      [105, 1],
      [65, 2],
      [110, 3],
    ])
  })

  it('drops an exercise whose only set is deleted', async () => {
    const squat = await exerciseId('Squat')
    const bench = await exerciseId('Bench Press')
    const workoutId = await repo.startWorkout()
    const first = await repo.addSet(workoutId, squat)
    await repo.addSet(workoutId, bench)

    await repo.deleteSet(first)

    expect(await repo.getWorkoutSets(workoutId)).toMatchObject([{ exerciseId: bench, order: 2 }])
  })

  it('does nothing when deleting a set that does not exist', async () => {
    const { workoutId, ids } = await interleaved()
    const before = await repo.getWorkoutSets(workoutId)

    await repo.deleteSet(ids.at(-1)! + 1)

    expect(await repo.getWorkoutSets(workoutId)).toEqual(before)
  })
})

describe('a workout that does not exist', () => {
  it('rejects adding a set and stores nothing', async () => {
    const squat = await exerciseId('Squat')

    await expect(repo.addSet(9999, squat)).rejects.toThrow('Workout not found')
    expect(await db.sets.count()).toBe(0)
  })

  it('rejects adding an exercise and stores nothing', async () => {
    const squat = await exerciseId('Squat')

    await expect(repo.addExerciseToWorkout(9999, squat)).rejects.toThrow('Workout not found')
    expect(await db.sets.count()).toBe(0)
  })
})

describe('adding an exercise to a workout', () => {
  it('adds one blank set when there is no history', async () => {
    const squat = await exerciseId('Squat')
    const workoutId = await repo.startWorkout()

    await repo.addExerciseToWorkout(workoutId, squat)

    expect(values(await repo.getWorkoutSets(workoutId))).toEqual([
      { exerciseId: squat, weightKg: 0, reps: 0, done: false },
    ])
  })

  it('copies weight and reps from the newest session, not done', async () => {
    const squat = await exerciseId('Squat')
    await finishedWorkout(2000, squat, [
      [100, 5],
      [105, 3],
    ])
    await finishedWorkout(1000, squat, [[80, 10]])
    const workoutId = await startWorkoutAt(3000)

    await repo.addExerciseToWorkout(workoutId, squat)

    expect(values(await repo.getWorkoutSets(workoutId))).toEqual([
      { exerciseId: squat, weightKg: 100, reps: 5, done: false },
      { exerciseId: squat, weightKg: 105, reps: 3, done: false },
    ])
  })

  it('does nothing when the exercise is already there', async () => {
    const squat = await exerciseId('Squat')
    const workoutId = await repo.startWorkout()
    await repo.addExerciseToWorkout(workoutId, squat)
    const sets = await repo.getWorkoutSets(workoutId)

    await repo.addExerciseToWorkout(workoutId, squat)

    expect(await repo.getWorkoutSets(workoutId)).toEqual(sets)
  })

  it('adds it once for two simultaneous calls', async () => {
    const squat = await exerciseId('Squat')
    const workoutId = await repo.startWorkout()

    await Promise.all([
      repo.addExerciseToWorkout(workoutId, squat),
      repo.addExerciseToWorkout(workoutId, squat),
    ])

    expect(await repo.getWorkoutSets(workoutId)).toHaveLength(1)
  })

  it('places exercises in the order they were added', async () => {
    const squat = await exerciseId('Squat')
    const bench = await exerciseId('Bench Press')
    await finishedWorkout(1000, squat, [
      [100, 5],
      [105, 3],
    ])
    const workoutId = await startWorkoutAt(2000)

    await repo.addExerciseToWorkout(workoutId, bench)
    await repo.addExerciseToWorkout(workoutId, squat)

    const sets = await repo.getWorkoutSets(workoutId)
    expect(sets.map((set) => set.exerciseId)).toEqual([bench, squat, squat])
    expect(new Set(sets.map((set) => set.order)).size).toBe(3)
  })
})

describe('getSessions', () => {
  it('returns finished workouts newest first, dated by start, with sets in order', async () => {
    const squat = await exerciseId('Squat')
    const newer = await finishedWorkout(2000, squat, [
      [100, 5],
      [105, 3],
    ])
    const older = await finishedWorkout(1000, squat, [[80, 10]])

    const sessions = await repo.getSessions(squat)

    expect(sessions.map(({ workoutId, date }) => ({ workoutId, date }))).toEqual([
      { workoutId: newer, date: 2000 },
      { workoutId: older, date: 1000 },
    ])
    expect(sessions[0].sets.map((set) => set.weightKg)).toEqual([100, 105])
  })

  it('leaves out the active workout, sets not done and other exercises', async () => {
    const squat = await exerciseId('Squat')
    const bench = await exerciseId('Bench Press')
    const finished = await finishedWorkout(1000, squat, [[100, 5]])
    await repo.addSet(finished, squat) // added after finishing, never confirmed
    await logSet(finished, bench, 60, 8)
    const active = await startWorkoutAt(2000)
    await logSet(active, squat, 120, 1)

    const sessions = await repo.getSessions(squat)

    expect(sessions).toHaveLength(1)
    expect(sessions[0].workoutId).toBe(finished)
    expect(values(sessions[0].sets)).toEqual([
      { exerciseId: squat, weightKg: 100, reps: 5, done: true },
    ])
  })

  it('applies the limit after skipping workouts with no done set', async () => {
    const squat = await exerciseId('Squat')
    const bench = await exerciseId('Bench Press')
    const first = await finishedWorkout(1000, squat, [[90, 5]])
    const second = await finishedWorkout(2000, squat, [[100, 5]])
    const benchOnly = await finishedWorkout(3000, bench, [[60, 8]])
    await repo.addSet(benchOnly, squat)

    expect((await repo.getSessions(squat, 2)).map((s) => s.workoutId)).toEqual([second, first])
    expect((await repo.getSessions(squat, 1)).map((s) => s.workoutId)).toEqual([second])
  })
})

describe('unit setting', () => {
  it('defaults to kg', async () => {
    expect(await repo.getUnit()).toBe('kg')
  })

  it('keeps the last unit set', async () => {
    await repo.setUnit('lb')
    expect(await repo.getUnit()).toBe('lb')

    await repo.setUnit('kg')
    expect(await repo.getUnit()).toBe('kg')
  })
})

describe('exportRows', () => {
  it('exports done sets of finished workouts, oldest first, numbered per exercise', async () => {
    const squat = await exerciseId('Squat')
    const bench = await exerciseId('Bench Press')
    await finishedWorkout(2000, squat, [[110, 5]])
    const older = await startWorkoutAt(1000)
    await logSet(older, squat, 100, 5)
    await logSet(older, bench, 60, 8)
    await logSet(older, squat, 105, 3)
    await repo.finishWorkout(older)
    await repo.addSet(older, squat) // not done
    const active = await startWorkoutAt(3000)
    await logSet(active, squat, 120, 1)

    expect(await repo.exportRows()).toEqual([
      { date: 1000, exercise: 'Squat', set: 1, weightKg: 100, reps: 5 },
      { date: 1000, exercise: 'Bench Press', set: 1, weightKg: 60, reps: 8 },
      { date: 1000, exercise: 'Squat', set: 2, weightKg: 105, reps: 3 },
      { date: 2000, exercise: 'Squat', set: 1, weightKg: 110, reps: 5 },
    ])
  })
})

describe('a workout that crosses midnight', () => {
  it('is exported under the day it started', async () => {
    const started = new Date(2026, 11, 23, 23, 30).getTime()
    const ended = new Date(2026, 11, 24, 0, 45).getTime()
    const squat = await exerciseId('Squat')
    const id = await startWorkoutAt(started)
    await logSet(id, squat, 100, 5)
    vi.spyOn(Date, 'now').mockReturnValue(ended)
    await logSet(id, squat, 105, 3)
    await repo.finishWorkout(id)

    const [, ...lines] = toCsv(await repo.exportRows()).split('\r\n')

    expect((await repo.getWorkout(id))!.finishedAt).toBe(ended)
    expect(lines).toEqual(['2026-12-23,23:30:00,Squat,1,100,5', '2026-12-23,23:30:00,Squat,2,105,3'])
  })
})

describe('deleting the last set', () => {
  it('deletes a finished workout with it', async () => {
    const workoutId = await finishedWorkout(1000, await exerciseId('Squat'), [[100, 5]])
    const [set] = await repo.getWorkoutSets(workoutId)

    await repo.deleteSet(set.id)

    expect(await repo.getWorkout(workoutId)).toBeUndefined()
  })

  it('keeps a finished workout that has other sets', async () => {
    const squat = await exerciseId('Squat')
    const workoutId = await finishedWorkout(1000, squat, [
      [100, 5],
      [105, 3],
    ])
    const [set] = await repo.getWorkoutSets(workoutId)

    await repo.deleteSet(set.id)

    expect(await repo.getWorkout(workoutId)).toMatchObject({ startedAt: 1000 })
  })

  it('keeps an active workout', async () => {
    const workoutId = await repo.startWorkout()
    const set = await repo.addSet(workoutId, await exerciseId('Squat'))

    await repo.deleteSet(set)

    expect(await repo.getWorkout(workoutId)).toBeDefined()
  })
})

describe('listHistory', () => {
  it('lists finished workouts newest first, each with its done sets in order', async () => {
    const squat = await exerciseId('Squat')
    const bench = await exerciseId('Bench Press')
    const older = await startWorkoutAt(1000)
    await logSet(older, squat, 100, 5)
    await logSet(older, bench, 60, 8)
    await logSet(older, squat, 105, 3)
    await repo.finishWorkout(older)
    await repo.addSet(older, squat) // not done
    const newer = await finishedWorkout(2000, bench, [[70, 5]])
    const active = await startWorkoutAt(3000)
    await logSet(active, squat, 120, 1)

    const history = await repo.listHistory()

    expect(history.map(({ workout }) => workout.id)).toEqual([newer, older])
    expect(history[1].sets.map((set) => set.weightKg)).toEqual([100, 60, 105])
  })

  it('is empty without finished workouts', async () => {
    await repo.startWorkout()
    expect(await repo.listHistory()).toEqual([])
  })
})

describe('putBackSet', () => {
  async function set(values: { weightKg: number; reps: number; done: boolean }) {
    const id = await repo.addSet(await repo.startWorkout(), await exerciseId('Squat'))
    await repo.updateSet(id, values)
    return id
  }
  const stored = (id: number) => db.sets.get(id)

  it('restores what was there before the values written since', async () => {
    const id = await set({ weightKg: 1234, reps: 5, done: true })

    await repo.putBackSet(id, { weightKg: { from: 1234, to: 100 } })

    expect(await stored(id)).toMatchObject({ weightKg: 100, reps: 5, done: true })
  })

  it('changes nothing if any value is someone else\'s', async () => {
    const id = await set({ weightKg: 1234, reps: 7, done: false })

    await repo.putBackSet(id, {
      weightKg: { from: 1234, to: 0 },
      reps: { from: 12, to: 0 },
    })

    expect(await stored(id)).toMatchObject({ weightKg: 1234, reps: 7 })
  })

  it('never empties a confirmed set', async () => {
    const id = await set({ weightKg: 60, reps: 12, done: true })

    await repo.putBackSet(id, { reps: { from: 12, to: 0 } })

    expect(await stored(id)).toMatchObject({ reps: 12 })
  })

  it('goes back once only, and says what is stored', async () => {
    const id = await set({ weightKg: 80, reps: 5, done: true })
    const edit = { weightKg: { from: 80, to: 100 } }
    expect(await repo.putBackSet(id, edit)).toMatchObject({ weightKg: 100, reps: 5, done: true })
    await repo.updateSet(id, { weightKg: 80 })

    expect(await repo.putBackSet(id, edit)).toMatchObject({ weightKg: 80 })
  })

  it('says what is stored when it changes nothing', async () => {
    const id = await set({ weightKg: 60, reps: 12, done: true })
    expect(await repo.putBackSet(id, { reps: { from: 9, to: 5 } })).toMatchObject({
      weightKg: 60,
      reps: 12,
      done: true,
    })
  })

  it('does nothing for a set that is gone', async () => {
    await expect(repo.putBackSet(9999, { reps: { from: 1, to: 5 } })).resolves.toBeUndefined()
  })
})

describe('updateSet while typing', () => {
  async function blankSet() {
    return repo.addSet(await repo.startWorkout(), await exerciseId('Squat'))
  }

  it('remembers the number from before the edit, which may come from another tab', async () => {
    const id = await blankSet()
    await repo.updateSet(id, { weightKg: 100, reps: 5 })
    const edit: repo.SetEdit = {}
    await repo.updateSet(id, { weightKg: 1 }, { edit, whole: null })
    await repo.updateSet(id, { weightKg: 12 }, { edit, whole: null })
    expect(edit).toEqual({ weightKg: { from: 12, to: 100 } })

    await repo.updateSet(id, { weightKg: 90 })
    await repo.updateSet(id, { weightKg: 123 }, { edit, whole: null })

    expect(edit).toEqual({ weightKg: { from: 123, to: 90 } })
  })

  it('starts anew once another tab has changed a set filled in by the edit', async () => {
    const id = await blankSet()
    const edit: repo.SetEdit = {}
    await repo.updateSet(id, { weightKg: 60 }, { edit, whole: { weightKg: 60, reps: 8 } })
    await repo.updateSet(id, { reps: 5 })

    await repo.updateSet(id, { weightKg: 70 }, { edit, whole: null })
    expect(edit).toEqual({ weightKg: { from: 70, to: 60 } })

    expect(await repo.putBackSet(id, edit, ['weightKg'])).toMatchObject({ weightKg: 60, reps: 5 })
  })

  it('still undoes one number of a set after the other was changed elsewhere', async () => {
    const id = await blankSet()
    await repo.updateSet(id, { weightKg: 100, reps: 5 })
    const edit: repo.SetEdit = {}
    await repo.updateSet(id, { weightKg: 12, reps: 6 }, { edit, whole: null })
    await repo.updateSet(id, { reps: 9 })

    expect(await repo.putBackSet(id, edit, ['weightKg'])).toMatchObject({ weightKg: 100, reps: 9 })
  })

  it('stores a blank set only as a whole', async () => {
    const id = await blankSet()
    const edit: repo.SetEdit = {}
    expect(await repo.updateSet(id, { reps: 8 }, { edit, whole: null })).toMatchObject({ reps: 0 })
    expect(edit).toEqual({})

    const whole = { weightKg: 60, reps: 8 }
    expect(await repo.updateSet(id, { weightKg: 60 }, { edit, whole })).toMatchObject(whole)
    expect(edit).toEqual({ weightKg: { from: 60, to: 0 }, reps: { from: 8, to: 0 } })
  })

  it('remembers nothing of a write that failed', async () => {
    const id = await blankSet()
    await repo.updateSet(id, { weightKg: 100, reps: 5 })
    const fail = () => {
      throw new Error('disk full')
    }
    db.sets.hook('updating', fail)
    const edit: repo.SetEdit = {}

    await expect(repo.updateSet(id, { reps: 8 }, { edit, whole: null })).rejects.toThrow()

    db.sets.hook('updating').unsubscribe(fail)
    expect(edit).toEqual({})
  })
})

describe('getLastSessions', () => {
  it('has the newest earlier session of each exercise, with its done sets in order', async () => {
    const [squat, bench, plank] = await Promise.all(['Squat', 'Bench Press', 'Plank'].map(exerciseId))
    const older = await finishedWorkout(1000, bench, [[60, 8]])
    await finishedWorkout(2000, squat, [[90, 5]])
    const newer = await finishedWorkout(3000, squat, [
      [100, 5],
      [102.5, 3],
    ])
    const id = await startWorkoutAt(4000)
    await logSet(id, squat, 105, 5)

    const last = await repo.getLastSessions(id, [squat, bench, plank])

    expect([...last.keys()].sort()).toEqual([squat, bench].sort())
    expect(last.get(squat)).toMatchObject({
      workoutId: newer,
      date: 3000,
      sets: [
        { weightKg: 100, reps: 5 },
        { weightKg: 102.5, reps: 3 },
      ],
    })
    expect(last.get(bench)).toMatchObject({ workoutId: older, date: 1000 })
  })

  it('goes back from an old workout, not to a later one or itself', async () => {
    const squat = await exerciseId('Squat')
    const first = await finishedWorkout(1000, squat, [[80, 5]])
    const second = await finishedWorkout(2000, squat, [[90, 5]])
    await finishedWorkout(3000, squat, [[100, 5]])

    expect((await repo.getLastSessions(second, [squat])).get(squat)?.workoutId).toBe(first)
    expect((await repo.getLastSessions(first, [squat])).size).toBe(0)
  })

  it('skips a workout in progress, and sessions with no done set', async () => {
    const squat = await exerciseId('Squat')
    const first = await finishedWorkout(1000, squat, [[80, 5]])
    const undone = await finishedWorkout(2000, squat, [[90, 5]])
    const [set] = await repo.getWorkoutSets(undone)
    await repo.updateSet(set.id, { done: false })
    await db.workouts.add({ startedAt: 2500, finishedAt: null })
    const last = await finishedWorkoutRecord(3000)

    expect((await repo.getLastSessions(last, [squat])).get(squat)?.workoutId).toBe(first)
  })

  it('finds one from hundreds of workouts ago', async () => {
    const [squat, bench] = await Promise.all(['Squat', 'Bench Press'].map(exerciseId))
    const old = await finishedWorkout(1000, bench, [[60, 8]])
    for (let day = 0; day < 230; day++) {
      const workoutId = await finishedWorkoutRecord(2000 + day)
      await db.sets.add({ workoutId, exerciseId: squat, weightKg: 100, reps: 5, order: 1, done: true })
    }
    const id = await finishedWorkoutRecord(9000)

    const last = await repo.getLastSessions(id, [bench, squat])

    expect(last.get(bench)?.workoutId).toBe(old)
    expect(last.get(squat)?.date).toBe(2229)
  })

  it('is empty for a workout that is gone', async () => {
    expect((await repo.getLastSessions(99, [await exerciseId('Squat')])).size).toBe(0)
  })
})

const finishedWorkoutRecord = (startedAt: number) =>
  db.workouts.add({ startedAt, finishedAt: startedAt + 1 })

describe('setExerciseNote', () => {
  it('trims, keeps line breaks, and removes a blank note', async () => {
    const id = await exerciseId('Squat')

    await repo.setExerciseNote(id, '  Seat 4\nSlow \n')
    expect((await repo.getExercise(id))?.note).toBe('Seat 4\nSlow')

    await repo.setExerciseNote(id, ' \n ')
    expect(await repo.getExercise(id)).not.toHaveProperty('note')
  })

  it('stores no more than a backup can hold', async () => {
    const id = await exerciseId('Squat')

    await repo.setExerciseNote(id, 'x'.repeat(MAX_NOTE + 5))

    expect((await repo.getExercise(id))?.note).toHaveLength(MAX_NOTE)
    const backup = JSON.stringify(await repo.createBackup())
    expect(() => parseBackup(backup)).not.toThrow()
  })
})

describe('editExerciseNote', () => {
  it('decides by the note that is stored, and returns what is then', async () => {
    const id = await exerciseId('Squat')
    await repo.setExerciseNote(id, 'Seat 4')
    const seen: string[] = []

    const kept = await repo.editExerciseNote(id, (stored) => {
      seen.push(stored)
      return null
    })
    const changed = await repo.editExerciseNote(id, (stored) => ` ${stored}, slow `)

    expect(seen).toEqual(['Seat 4'])
    expect(kept?.note).toBe('Seat 4')
    expect(changed?.note).toBe('Seat 4, slow')
    expect(changed!.at).toBeGreaterThan(kept!.at)
    expect((await repo.getExercise(id))?.note).toBe('Seat 4, slow')
  })

  it('sees every earlier write, and has an empty text for no note', async () => {
    const id = await exerciseId('Squat')
    const add = (text: string) => repo.editExerciseNote(id, (stored) => stored + text)

    await Promise.all(['a', 'b', 'c'].map(add))

    expect((await repo.getExercise(id))?.note).toBe('abc')
    expect(await repo.editExerciseNote(99_999, () => 'x')).toBeUndefined()
  })
})
