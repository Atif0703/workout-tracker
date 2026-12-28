import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { parseBackup, type Backup } from '../lib/backup.ts'
import { exerciseId, resetDatabase } from '../test/data.ts'
import { db } from './db.ts'
import * as repo from './repo.ts'

beforeEach(resetDatabase)
afterEach(() => {
  vi.restoreAllMocks()
})

/** Adds a workout of sets given as [exercise name, weightKg, reps, done]. */
async function addWorkout(
  startedAt: number,
  finishedAt: number | null,
  sets: [string, number, number, boolean?][],
) {
  const workoutId = await db.workouts.add({ startedAt, finishedAt })
  for (const [index, [name, weightKg, reps, done = true]] of sets.entries()) {
    const id = await exerciseId(name)
    await db.sets.add({ workoutId, exerciseId: id, weightKg, reps, order: index + 1, done })
  }
  return workoutId
}

/** All tables, to see that nothing changed. */
async function everything() {
  return Promise.all(db.tables.map((table) => table.toArray()))
}

/** A database whose exercises have other ids than a new one's. */
async function useOtherIds(names: string[]) {
  await db.exercises.clear()
  await db.exercises.bulkAdd(names.map((name) => ({ name, custom: false })))
}

const NOTHING_ADDED = { added: 0, skipped: 0, lowered: 0, exercises: 0, routines: 0, notes: 0 }

const viaFile = (backup: Backup) => parseBackup(JSON.stringify(backup))

/** Two workouts with sets of alternating exercises, notes, a routine and lb. */
async function fillDatabase() {
  await repo.addExercise('Sled Push')
  await repo.addExercise('Never used')
  await addWorkout(3000, 4000, [['Squat', 100, 5]])
  await addWorkout(1000, 2000, [
    ['Squat', 61.23501, 5],
    ['Sled Push', 0, 12],
    ['Squat', 62.5, 4],
    ['Dip', 10, 3, false],
  ])
  await repo.setExerciseNote(await exerciseId('Plank'), 'On elbows')
  const routine = ['Sled Push', 'Squat', 'Lunge'].map(exerciseId)
  await repo.saveRoutine({ name: 'Leg day', exerciseIds: await Promise.all(routine) })
  await repo.setUnit('lb')
}

const EXPECTED = {
  app: 'workout-tracker',
  format: 1,
  unit: 'lb',
  exercises: [
    { name: 'Lunge', custom: false },
    { name: 'Never used', custom: true },
    { name: 'Plank', custom: false, note: 'On elbows' },
    { name: 'Sled Push', custom: true },
    { name: 'Squat', custom: false },
  ],
  routines: [{ name: 'Leg day', exercises: ['Sled Push', 'Squat', 'Lunge'] }],
  workouts: [
    {
      startedAt: 1000,
      finishedAt: 2000,
      sets: [
        { exercise: 'Squat', weightKg: 61.23501, reps: 5 },
        { exercise: 'Sled Push', weightKg: 0, reps: 12 },
        { exercise: 'Squat', weightKg: 62.5, reps: 4 },
      ],
    },
    { startedAt: 3000, finishedAt: 4000, sets: [{ exercise: 'Squat', weightKg: 100, reps: 5 }] },
  ],
}

describe('createBackup', () => {
  it('has the finished workouts with their done sets, and what goes with them', async () => {
    await fillDatabase()
    await addWorkout(5000, null, [['Dip', 20, 5]])
    vi.spyOn(Date, 'now').mockReturnValue(9000)

    expect(await repo.createBackup()).toEqual({ ...EXPECTED, savedAt: 9000 })
  })

  it('leaves out workouts without a done set, and what a routine has lost', async () => {
    await addWorkout(1000, 2000, [['Squat', 100, 5, false]])
    await repo.saveRoutine({ name: 'Old', exerciseIds: [9999, await exerciseId('Dip')] })

    const backup = await repo.createBackup()

    expect(backup.workouts).toEqual([])
    expect(backup.routines).toEqual([{ name: 'Old', exercises: ['Dip'] }])
  })

  it('keeps numbers above what can be typed now, and can be restored', async () => {
    await addWorkout(1000, 2000, [['Squat', 1_000_000, 50_000]])

    const backup = await repo.createBackup()

    expect(backup.workouts[0].sets).toEqual([
      { exercise: 'Squat', weightKg: 1_000_000, reps: 50_000 },
    ])
    await resetDatabase()
    expect(await repo.restoreBackup(viaFile(backup))).toEqual({
      ...NOTHING_ADDED,
      added: 1,
      lowered: 1,
    })
    expect((await repo.createBackup()).workouts[0].sets).toEqual([
      { exercise: 'Squat', weightKg: 9999, reps: 9999 },
    ])
  })

  it('can be restored even if the clock was set back during a workout', async () => {
    await addWorkout(5000, 1000, [['Squat', 100, 5]])

    const backup = viaFile(await repo.createBackup())

    expect(backup.workouts).toMatchObject([{ startedAt: 5000, finishedAt: 5000 }])
  })
})

describe('restoreBackup', () => {
  it('counts the lowered sets of the workouts that it adds, each once', async () => {
    await addWorkout(1000, 2000, [['Squat', 10_000, 5]])
    await addWorkout(3000, 4000, [
      ['Squat', 10_000, 10_000],
      ['Squat', 9999, 9999],
      ['Squat', 50, 10_000],
    ])
    const backup = viaFile(await repo.createBackup())
    await db.workouts.where('startedAt').equals(3000).delete()

    expect(await repo.restoreBackup(backup)).toEqual({
      ...NOTHING_ADDED,
      added: 1,
      skipped: 1,
      lowered: 2,
    })
    expect(await repo.restoreBackup(backup)).toEqual({ ...NOTHING_ADDED, skipped: 2 })
  })

  it('adds many routines without reading them all again for each', async () => {
    await repo.saveRoutine({ name: 'Day 5', exerciseIds: await Promise.all(['Dip'].map(exerciseId)) })
    const names = Array.from({ length: 2000 }, (_, index) => `Day ${index}`)
    const read = vi.spyOn(db.routines, 'toArray')

    await repo.restoreBackup({
      app: 'workout-tracker',
      format: 1,
      savedAt: 1,
      unit: 'kg',
      exercises: [{ name: 'Squat', custom: false }],
      // One of them twice, and an exercise twice.
      routines: [...names, ' day 7'].map((name) => ({ name, exercises: ['Squat', 'squat'] })),
      workouts: [],
    })

    expect(read).toHaveBeenCalledOnce()
    const routines = await db.routines.toArray()
    expect(routines).toHaveLength(2000)
    const [squat, dip] = await Promise.all(['Squat', 'Dip'].map(exerciseId))
    expect(routines.find(({ name }) => name === 'Day 5')!.exerciseIds).toEqual([dip])
    expect(routines.find(({ name }) => name === 'Day 7')!.exerciseIds).toEqual([squat])
  })

  async function saved() {
    await fillDatabase()
    const backup = viaFile(await repo.createBackup())
    await resetDatabase()
    return backup
  }

  it('brings everything back into a new database, in the same order', async () => {
    const backup = await saved()

    expect(await repo.restoreBackup(backup)).toEqual({
      ...NOTHING_ADDED,
      added: 2,
      exercises: 2,
      routines: 1,
      notes: 1,
    })

    expect(await repo.createBackup()).toMatchObject(EXPECTED)
    const [, first] = await repo.listFinishedWorkouts()
    expect((await repo.getWorkoutSets(first.id)).map((set) => set.order)).toEqual([1, 2, 3])
  })

  it('attaches sets and routines by name where the ids differ', async () => {
    const backup = await saved()
    await useOtherIds(['Bench Press', 'lunge', ' SQUAT '])

    await repo.restoreBackup(backup)

    const exercises = await repo.listExercises()
    expect(exercises.map(({ name, custom }) => [name, custom])).toEqual(
      expect.arrayContaining([
        ['Sled Push', true],
        ['Plank', false],
        [' SQUAT ', false],
        ['lunge', false],
      ]),
    )
    expect(exercises).toHaveLength(6)
    const squat = exercises.find(({ name }) => name === ' SQUAT ')!
    const sessions = await repo.getSessions(squat.id)
    expect(sessions.map(({ sets }) => sets.map((set) => set.weightKg))).toEqual([
      [100],
      [61.23501, 62.5],
    ])
    const names = new Map(exercises.map(({ id, name }) => [id, name]))
    const [routine] = await repo.listRoutines()
    expect(routine.exerciseIds.map((id) => names.get(id))).toEqual(['Sled Push', ' SQUAT ', 'lunge'])
  })

  it('changes nothing the second time', async () => {
    const backup = await saved()
    await repo.restoreBackup(backup)
    const before = await everything()

    expect(await repo.restoreBackup(backup)).toEqual({ ...NOTHING_ADDED, skipped: 2 })

    expect(await everything()).toEqual(before)
  })

  it('only adds: what is here is kept as it is', async () => {
    const backup = await saved()
    await addWorkout(1000, 1500, [['Dip', 5, 5]])
    await repo.setExerciseNote(await exerciseId('Plank'), 'Mine')
    await repo.saveRoutine({ name: 'leg DAY', exerciseIds: [await exerciseId('Dip')] })
    const [workouts, sets, routines] = [
      await db.workouts.toArray(),
      await db.sets.toArray(),
      await db.routines.toArray(),
    ]

    expect(await repo.restoreBackup(backup)).toEqual({
      ...NOTHING_ADDED,
      added: 1,
      skipped: 1,
      exercises: 2,
    })

    expect(await db.workouts.toArray()).toEqual([
      ...workouts,
      expect.objectContaining({ startedAt: 3000, finishedAt: 4000 }),
    ])
    expect((await db.sets.toArray()).slice(0, 1)).toEqual(sets)
    expect(await db.sets.count()).toBe(2)
    expect(await db.routines.toArray()).toEqual(routines)
    expect((await repo.getExercise(await exerciseId('Plank')))?.note).toBe('Mine')
    expect(await repo.getUnit()).toBe('kg')
  })

  it('leaves a workout in progress alone, even one that is in the file', async () => {
    const backup = await saved()
    const active = await addWorkout(1000, null, [['Dip', 5, 5, false]])
    const sets = await repo.getWorkoutSets(active)

    expect(await repo.restoreBackup(backup)).toEqual({
      added: 1,
      skipped: 1,
      lowered: 0,
      exercises: 2,
      routines: 1,
      notes: 1,
    })

    expect(await repo.getActiveWorkout()).toEqual({ id: active, startedAt: 1000, finishedAt: null })
    expect(await repo.getWorkoutSets(active)).toEqual(sets)
    expect(await repo.getUnit()).toBe('kg')
  })

  it('takes things that are in the file twice once', async () => {
    const set = { exercise: 'sled push', weightKg: 1, reps: 1 }
    const workout = { startedAt: 1000, finishedAt: 2000, sets: [set] }

    const result = await repo.restoreBackup({
      app: 'workout-tracker',
      format: 1,
      savedAt: 1,
      unit: 'kg',
      exercises: [
        { name: 'Sled Push', custom: true },
        { name: 'SLED PUSH', custom: true, note: 'Low' },
        { name: 'sled push', custom: true, note: 'High' },
      ],
      routines: [
        { name: 'A', exercises: ['Sled Push', 'SLED PUSH'] },
        { name: 'a', exercises: [] },
      ],
      workouts: [workout, workout],
    })

    expect(result).toEqual({
      ...NOTHING_ADDED,
      added: 1,
      skipped: 1,
      exercises: 1,
      routines: 1,
      notes: 1,
    })
    const id = await exerciseId('Sled Push')
    expect(await db.exercises.where('id').above(33).toArray()).toEqual([
      { id, name: 'Sled Push', custom: true, note: 'Low' },
    ])
    expect(await repo.listRoutines()).toMatchObject([{ name: 'A', exerciseIds: [id] }])
    expect(await db.sets.count()).toBe(1)
  })

  it('leaves nothing behind when it fails half-way', async () => {
    const backup = await saved()
    const before = await everything()
    const fail = () => {
      throw new Error('full')
    }
    db.sets.hook('creating', fail)

    await expect(repo.restoreBackup(backup)).rejects.toThrow()

    db.sets.hook('creating').unsubscribe(fail)
    expect(await everything()).toEqual(before)
  })

  it('leaves nothing behind when a set has an exercise that is not listed', async () => {
    const backup = await saved()
    backup.exercises = backup.exercises.filter(({ name }) => name !== 'Sled Push')
    const before = await everything()

    await expect(repo.restoreBackup(backup)).rejects.toThrow()

    expect(await everything()).toEqual(before)
  })
})
