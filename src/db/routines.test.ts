import { beforeEach, describe, expect, it } from 'vitest'
import { exerciseId, finishedWorkout, resetDatabase } from '../test/data.ts'
import { db } from './db.ts'
import * as repo from './repo.ts'

beforeEach(resetDatabase)

const ids = (...names: string[]) => Promise.all(names.map(exerciseId))

describe('exercise notes', () => {
  it('are saved without their outer spaces, and removed when blank', async () => {
    const [id] = await ids('Squat')

    await repo.setExerciseNote(id, ' Seat 4 ')
    expect(await repo.getExercise(id)).toEqual({ id, name: 'Squat', custom: false, note: 'Seat 4' })

    await repo.setExerciseNote(id, '  ')
    expect(await repo.getExercise(id)).toStrictEqual({ id, name: 'Squat', custom: false })
  })
})

describe('routines', () => {
  it('are listed alphabetically, ignoring case', async () => {
    for (const name of ['pull', 'Legs', 'Push']) await repo.saveRoutine({ name, exerciseIds: [] })

    expect((await repo.listRoutines()).map(({ name }) => name)).toEqual(['Legs', 'pull', 'Push'])
  })

  it('keep the order of their exercises, each once', async () => {
    const id = await repo.saveRoutine({ name: ' Push ', exerciseIds: [5, 2, 5, 9, 2] })

    expect(await repo.getRoutine(id)).toEqual({ id, name: 'Push', exerciseIds: [5, 2, 9] })
  })

  it('can be changed, also just the case of the name', async () => {
    const id = await repo.saveRoutine({ name: 'push', exerciseIds: [1] })

    expect(await repo.saveRoutine({ id, name: 'Push', exerciseIds: [2, 1] })).toBe(id)

    expect(await repo.listRoutines()).toEqual([{ id, name: 'Push', exerciseIds: [2, 1] }])
  })

  it('need a name of their own', async () => {
    await repo.saveRoutine({ name: 'Push', exerciseIds: [] })
    const id = await repo.saveRoutine({ name: 'Pull', exerciseIds: [] })
    const save = (name: string) => repo.saveRoutine({ id, name, exerciseIds: [1] })

    await expect(save(' ')).rejects.toThrow(new repo.RoutineNameError('Enter a name'))
    await expect(save(' PUSH ')).rejects.toThrow(
      new repo.RoutineNameError('That routine already exists'),
    )
    expect(await repo.getRoutine(id)).toEqual({ id, name: 'Pull', exerciseIds: [] })
  })

  it('can be deleted', async () => {
    const id = await repo.saveRoutine({ name: 'Push', exerciseIds: [] })

    await repo.deleteRoutine(id)

    expect(await repo.getRoutine(id)).toBeUndefined()
  })

  it('have three examples of built-in exercises, added where the name is free', async () => {
    await repo.saveRoutine({ name: 'push DAY', exerciseIds: [1] })

    await repo.addExampleRoutines()
    await repo.addExampleRoutines()

    const [legs, pull, push, ...others] = await repo.listRoutines()
    expect([legs.name, pull.name, push.name]).toEqual(['Leg day', 'Pull day', 'push DAY'])
    expect(others).toEqual([])
    expect(push.exerciseIds).toEqual([1])
    for (const { exerciseIds } of [legs, pull]) {
      expect(exerciseIds).toHaveLength(5)
      expect(await db.exercises.bulkGet(exerciseIds)).not.toContain(undefined)
    }
  })
})

describe('starting from a routine', () => {
  const values = async (workoutId: number) =>
    (await repo.getWorkoutSets(workoutId)).map(({ exerciseId, weightKg, reps, order, done }) => [
      exerciseId,
      weightKg,
      reps,
      order,
      done,
    ])

  it("adds its exercises in order, with last time's sets", async () => {
    const [squat, dip] = await ids('Squat', 'Dip')
    await finishedWorkout([
      ['Squat', 100, 5],
      ['Squat', 90, 8],
    ])
    const routine = await repo.saveRoutine({ name: 'A', exerciseIds: [dip, squat] })

    const id = await repo.startWorkout(routine)

    expect(await repo.getActiveWorkout()).toMatchObject({ id })
    expect(await values(id)).toEqual([
      [dip, 0, 0, 1, false],
      [squat, 100, 5, 2, false],
      [squat, 90, 8, 3, false],
    ])
  })

  it('skips exercises that are gone or there twice', async () => {
    const [squat] = await ids('Squat')
    const routine = await db.routines.add({ name: 'A', exerciseIds: [9999, squat, squat] })

    expect(await values(await repo.startWorkout(routine))).toEqual([[squat, 0, 0, 1, false]])
  })

  it('starts an empty workout if the routine is gone', async () => {
    expect(await values(await repo.startWorkout(9999))).toEqual([])
  })

  it('leaves a workout in progress as it is', async () => {
    const active = await repo.startWorkout()
    const routine = await repo.saveRoutine({ name: 'A', exerciseIds: await ids('Squat') })

    expect(await repo.startWorkout(routine)).toBe(active)
    expect(await values(active)).toEqual([])
  })

  it('says when a workout is already in progress, and otherwise starts one', async () => {
    const routine = await repo.saveRoutine({ name: 'A', exerciseIds: await ids('Squat') })

    const started = await repo.startRoutine(routine)

    expect(await repo.getActiveWorkout()).toMatchObject({ id: started })
    expect(await values(started!)).toHaveLength(1)
    expect(await repo.startRoutine(routine)).toBeNull()
  })
})
