import { Dexie } from 'dexie'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { db } from './db.ts'
import * as repo from './repo.ts'

// The app's first published schema, written out so that a change to db.ts can't change it.
const VERSION_1 = {
  exercises: '++id',
  workouts: '++id, startedAt',
  sets: '++id, workoutId, exerciseId',
  settings: 'key',
}
const DATA = {
  exercises: [
    { id: 1, name: 'Bench Press', custom: false },
    { id: 7, name: 'Squat', custom: false },
    { id: 40, name: 'Sled Push', custom: true },
  ],
  workouts: [
    { id: 3, startedAt: 1000, finishedAt: 2000 },
    { id: 4, startedAt: 3000, finishedAt: null },
  ],
  sets: [
    { id: 10, workoutId: 3, exerciseId: 40, weightKg: 61.23501, reps: 5, order: 1, done: true },
    { id: 11, workoutId: 3, exerciseId: 7, weightKg: 0, reps: 12, order: 2, done: true },
    { id: 12, workoutId: 4, exerciseId: 7, weightKg: 100, reps: 5, order: 1, done: true },
    { id: 13, workoutId: 4, exerciseId: 7, weightKg: 0, reps: 0, order: 2, done: false },
  ],
  settings: [{ key: 'unit', value: 'lb' }],
}

function versionOne() {
  const old = new Dexie('workout-tracker')
  old.version(1).stores(VERSION_1)
  return old
}

async function contents(database: Dexie) {
  const tables = Object.keys(DATA).map(async (name) => [name, await database.table(name).toArray()])
  return Object.fromEntries(await Promise.all(tables))
}

beforeEach(async () => {
  await db.delete()
  const old = versionOne()
  for (const [name, records] of Object.entries(DATA)) await old.table(name).bulkAdd(records)
  old.close()
})

afterEach(async () => {
  vi.restoreAllMocks()
  await db.delete()
})

it('keeps every record of a version 1 database, with a workout in progress', async () => {
  await db.open()

  expect(db.verno).toBe(2)
  expect(await contents(db)).toEqual(DATA)
  expect(await repo.getActiveWorkout()).toEqual(DATA.workouts[1])
  expect(await repo.listRoutines()).toEqual([])
})

it('works on after the upgrade', async () => {
  await db.open()

  await repo.saveRoutine({ name: 'Legs', exerciseIds: [7] })
  await repo.finishWorkout(4)
  const id = await repo.startWorkout((await repo.listRoutines())[0].id)

  expect((await repo.getWorkoutSets(id)).map(({ weightKg, reps }) => [weightKg, reps])).toEqual([
    [100, 5],
  ])
})

it('can still be used by version 1 of the app, whose changes are kept', async () => {
  await db.open()
  await repo.saveRoutine({ name: 'Legs', exerciseIds: [7] })
  db.close()

  const old = versionOne()
  await old.table('workouts').add({ startedAt: 5000, finishedAt: 6000 })
  old.close()
  await db.open()

  expect(await db.workouts.count()).toBe(3)
  expect(await repo.listRoutines()).toHaveLength(1)
})

it('upgrades while version 1 is open elsewhere, which carries on', async () => {
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  const old = versionOne()
  await old.open()

  await db.open()

  expect(await contents(db)).toEqual(DATA)
  expect(await contents(old)).toEqual(DATA)
  old.close()
})
