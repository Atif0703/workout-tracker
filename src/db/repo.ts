import type { toCsv } from '../lib/csv.ts'
import type { Exercise, Session, SetEntry, Unit, Workout } from '../types.ts'
import { db } from './db.ts'

/** The database could not be read, or not even opened. */
export class ReadError extends Error {
  readonly wasOpen = db.isOpen()

  constructor(cause: unknown) {
    super('The database could not be read', { cause })
  }
}

/** Does nothing if it is open. Rejects with a ReadError. */
export async function openDatabase(): Promise<void> {
  try {
    await db.open()
  } catch (error) {
    throw new ReadError(error)
  }
}

// IndexedDB can't index null, so unfinished workouts are found by filtering.
const isFinished = (workout: Workout) => workout.finishedAt !== null

export function getActiveWorkout(): Promise<Workout | undefined> {
  return db.workouts.filter((workout) => !isFinished(workout)).first()
}

export function getWorkout(id: number): Promise<Workout | undefined> {
  return db.workouts.get(id)
}

/** Newest start first. */
export function listFinishedWorkouts(): Promise<Workout[]> {
  return db.workouts.orderBy('startedAt').reverse().filter(isFinished).toArray()
}

/** Returns the active workout's id if there is one. */
export function startWorkout(): Promise<number> {
  return db.transaction('rw', db.workouts, async () => {
    const active = await getActiveWorkout()
    if (active) return active.id
    return db.workouts.add({ startedAt: Date.now(), finishedAt: null })
  })
}

/**
 * Deletes the matching sets. The same exercise's later sets move up into the freed
 * order values, so each exercise keeps its place in the workout.
 * Must run inside a transaction on db.sets.
 */
async function removeSets(workoutId: number, isRemoved: (set: SetEntry) => boolean): Promise<void> {
  const freeOrders = new Map<number, number[]>()
  for (const set of await getWorkoutSets(workoutId)) {
    const orders = freeOrders.get(set.exerciseId) ?? []
    freeOrders.set(set.exerciseId, orders)
    orders.push(set.order)

    if (isRemoved(set)) {
      await db.sets.delete(set.id)
    } else {
      const order = orders.shift()!
      if (order !== set.order) await db.sets.update(set.id, { order })
    }
  }
}

/** Removes sets not done, and the whole workout if none remain. */
export function finishWorkout(id: number): Promise<void> {
  return db.transaction('rw', db.workouts, db.sets, async () => {
    const workout = await getWorkout(id)
    if (!workout || isFinished(workout)) return

    await removeSets(id, (set) => !set.done)
    if ((await db.sets.where('workoutId').equals(id).count()) === 0) {
      await db.workouts.delete(id)
    } else {
      await db.workouts.update(id, { finishedAt: Date.now() })
    }
  })
}

export function deleteWorkout(id: number): Promise<void> {
  return db.transaction('rw', db.workouts, db.sets, async () => {
    await db.sets.where('workoutId').equals(id).delete()
    await db.workouts.delete(id)
  })
}

export function getWorkoutSets(workoutId: number): Promise<SetEntry[]> {
  return db.sets.where('workoutId').equals(workoutId).sortBy('order')
}

type NewSet = Pick<SetEntry, 'weightKg' | 'reps'>

/** Appends sets, not done, after every set already in the workout. Returns the last new id. */
function appendSets(
  workoutSets: SetEntry[],
  workoutId: number,
  exerciseId: number,
  values: NewSet[],
): Promise<number> {
  const nextOrder = (workoutSets.at(-1)?.order ?? 0) + 1
  return db.sets.bulkAdd(
    values.map(({ weightKg, reps }, index) => ({
      workoutId,
      exerciseId,
      weightKg,
      reps,
      order: nextOrder + index,
      done: false,
    })),
  )
}

const BLANK_SET: NewSet = { weightKg: 0, reps: 0 }

/** Must run inside a transaction on db.workouts. */
async function requireWorkout(id: number): Promise<void> {
  if (!(await getWorkout(id))) throw new Error('Workout not found')
}

/** Adds the exercise with the sets of its last session, unless it is already in the workout. */
export function addExerciseToWorkout(workoutId: number, exerciseId: number): Promise<void> {
  return db.transaction('rw', db.workouts, db.sets, async () => {
    await requireWorkout(workoutId)
    const workoutSets = await getWorkoutSets(workoutId)
    if (workoutSets.some((set) => set.exerciseId === exerciseId)) return

    const [lastSession] = await getSessions(exerciseId, 1)
    await appendSets(workoutSets, workoutId, exerciseId, lastSession?.sets ?? [BLANK_SET])
  })
}

/** Adds a copy of the exercise's previous set in this workout, or a blank one. */
export function addSet(workoutId: number, exerciseId: number): Promise<number> {
  return db.transaction('rw', db.workouts, db.sets, async () => {
    await requireWorkout(workoutId)
    const workoutSets = await getWorkoutSets(workoutId)
    const previous = workoutSets.findLast((set) => set.exerciseId === exerciseId)
    return appendSets(workoutSets, workoutId, exerciseId, [previous ?? BLANK_SET])
  })
}

export async function updateSet(
  id: number,
  patch: Partial<Pick<SetEntry, 'weightKg' | 'reps' | 'done'>>,
): Promise<void> {
  await db.sets.update(id, patch)
}

/** A finished workout left without any set is deleted too. */
export function deleteSet(id: number): Promise<void> {
  return db.transaction('rw', db.workouts, db.sets, async () => {
    const set = await db.sets.get(id)
    if (!set) return

    await removeSets(set.workoutId, (other) => other.id === id)
    const workout = await getWorkout(set.workoutId)
    if (
      workout &&
      isFinished(workout) &&
      (await db.sets.where('workoutId').equals(workout.id).count()) === 0
    ) {
      await db.workouts.delete(workout.id)
    }
  })
}

/** Finished workouts with a done set of the exercise, newest first. */
export async function getSessions(exerciseId: number, limit?: number): Promise<Session[]> {
  const done = await db.sets
    .where('exerciseId')
    .equals(exerciseId)
    .filter((set) => set.done)
    .sortBy('order')
  const setsByWorkout = new Map<number, SetEntry[]>()
  for (const set of done) {
    const sets = setsByWorkout.get(set.workoutId)
    if (sets) sets.push(set)
    else setsByWorkout.set(set.workoutId, [set])
  }

  return (await listFinishedWorkouts())
    .flatMap(({ id, startedAt }) => {
      const sets = setsByWorkout.get(id)
      return sets ? [{ workoutId: id, date: startedAt, sets }] : []
    })
    .slice(0, limit)
}

/** Alphabetical, ignoring case. */
export async function listExercises(): Promise<Exercise[]> {
  const exercises = await db.exercises.toArray()
  return exercises.sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }))
}

export function getExercise(id: number): Promise<Exercise | undefined> {
  return db.exercises.get(id)
}

/** A refused exercise name. The message is meant to be shown to the user. */
export class ExerciseNameError extends Error {}

/** Adds a custom exercise. Throws ExerciseNameError for a blank or taken name. */
export async function addExercise(name: string): Promise<number> {
  const trimmed = name.trim()
  if (!trimmed) throw new ExerciseNameError('Enter a name')

  return db.transaction('rw', db.exercises, async () => {
    const lower = trimmed.toLowerCase()
    const exercises = await db.exercises.toArray()
    if (exercises.some((exercise) => exercise.name.toLowerCase() === lower)) {
      throw new ExerciseNameError('That exercise already exists')
    }
    return db.exercises.add({ name: trimmed, custom: true })
  })
}

export async function getUnit(): Promise<Unit> {
  return (await db.settings.get('unit'))?.value ?? 'kg'
}

export async function setUnit(unit: Unit): Promise<void> {
  await db.settings.put({ key: 'unit', value: unit })
}

/** Finished workouts, newest start first, each with its done sets in workout order. */
export function listHistory(): Promise<{ workout: Workout; sets: SetEntry[] }[]> {
  return db.transaction('r', db.workouts, db.sets, async () => {
    const history = (await listFinishedWorkouts()).map((workout) => ({
      workout,
      sets: [] as SetEntry[],
    }))
    const setsOf = new Map(history.map(({ workout, sets }) => [workout.id, sets]))
    const done = await db.sets
      .where('workoutId')
      .anyOf([...setsOf.keys()])
      .filter((set) => set.done)
      .sortBy('order')
    for (const set of done) setsOf.get(set.workoutId)!.push(set)
    return history
  })
}

/** Done sets of finished workouts, oldest workout first, numbered per exercise. */
export async function exportRows(): Promise<Parameters<typeof toCsv>[0]> {
  const names = new Map((await db.exercises.toArray()).map(({ id, name }) => [id, name]))
  const rows: Parameters<typeof toCsv>[0] = []
  for (const { workout, sets } of (await listHistory()).reverse()) {
    const counts = new Map<number, number>()
    for (const set of sets) {
      const number = (counts.get(set.exerciseId) ?? 0) + 1
      counts.set(set.exerciseId, number)
      rows.push({
        date: workout.startedAt,
        exercise: names.get(set.exerciseId)!,
        set: number,
        weightKg: set.weightKg,
        reps: set.reps,
      })
    }
  }
  return rows
}
