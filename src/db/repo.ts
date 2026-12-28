import type { Backup } from '../lib/backup.ts'
import type { toCsv } from '../lib/csv.ts'
import { normalizeName } from '../lib/names.ts'
import { MAX_AMOUNT, trimNote } from '../lib/validate.ts'
import type { Exercise, Routine, Session, SetEntry, Unit, Workout } from '../types.ts'
import { db } from './db.ts'
import { nextMoment } from './moment.ts'
import { EXAMPLE_ROUTINES } from './seed.ts'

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

/**
 * Calls the listener if opening the database has to wait for a page with an older version of
 * the app to close. It goes on by itself after that. Returns a function to stop listening.
 */
export function onOpenBlocked(listener: () => void): () => void {
  db.on('blocked', listener)
  return () => db.on('blocked').unsubscribe(listener)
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

/**
 * Returns the active workout's id if there is one. Otherwise starts a workout, with the
 * routine's exercises if one is given and still exists.
 */
export function startWorkout(routineId?: number): Promise<number> {
  return db.transaction('rw', db.workouts, db.sets, db.routines, db.exercises, async () => {
    const active = await getActiveWorkout()
    if (active) return active.id

    const id = await db.workouts.add({ startedAt: Date.now(), finishedAt: null })
    const routine = routineId === undefined ? undefined : await getRoutine(routineId)
    for (const exerciseId of routine?.exerciseIds ?? []) {
      if (await getExercise(exerciseId)) await addExerciseToWorkout(id, exerciseId)
    }
    return id
  })
}

/** Starts a workout with the routine's exercises. Resolves to null if one is in progress. */
export function startRoutine(routineId: number): Promise<number | null> {
  return db.transaction('rw', db.workouts, db.sets, db.routines, db.exercises, async () =>
    (await getActiveWorkout()) ? null : startWorkout(routineId),
  )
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

export type SetNumber = 'weightKg' | 'reps'

/** What is stored of a set, and at which moment it was. */
export type StoredSet = Pick<SetEntry, SetNumber | 'done'> & { at: number }

/** For each number that an edit has stored: that number, and the one that it replaced. */
export type SetEdit = Partial<Record<SetNumber, { from: number; to: number }>>

const SET_NUMBERS: SetNumber[] = ['weightKg', 'reps']

/** Whether a set has no numbers yet. */
export const isBlankSet = (set: Pick<SetEntry, 'reps' | 'done'>) => !set.done && set.reps === 0

const toStored = ({ weightKg, reps, done }: SetEntry): StoredSet => ({
  weightKg,
  reps,
  done,
  at: nextMoment(),
})

/**
 * What an edit can still undo, with this stored: not a number that another tab has replaced,
 * and nothing of a set that the edit filled in if that goes for either number.
 */
export function remainingEdit(edit: SetEdit, set: Pick<SetEntry, SetNumber>): SetEdit {
  const own = SET_NUMBERS.filter((name) => edit[name]?.from === set[name])
  const isWhole = own.length === SET_NUMBERS.length
  if (edit.reps?.to === 0 && !isWhole) return {}
  return Object.fromEntries(own.map((name) => [name, edit[name]]))
}

/**
 * Changes a set and returns what is stored then, or undefined if the set is gone. For numbers
 * being typed, `edit` is kept up to date with how to undo them, and a blank set takes only
 * `whole`, both its numbers, or nothing: one number alone is not a set.
 */
export async function updateSet(
  id: number,
  patch: Partial<Pick<SetEntry, SetNumber | 'done'>>,
  typing?: { edit: SetEdit; whole: Pick<SetEntry, SetNumber> | null },
): Promise<StoredSet | undefined> {
  let edited: SetEdit = {}
  const stored = await db.transaction('rw', db.sets, async () => {
    const set = await db.sets.get(id)
    if (!set) return undefined

    let changes = patch
    if (typing && isBlankSet(set)) {
      if (!typing.whole) {
        edited = typing.edit
        return toStored(set)
      }
      changes = { ...patch, ...typing.whole }
    }
    await db.sets.update(id, changes)
    if (typing) edited = remainingEdit(typing.edit, set)
    for (const name of SET_NUMBERS) {
      const number = changes[name]
      if (number === undefined) continue
      // Unless the edit stored it itself, the number replaced is the one to go back to.
      edited[name] = { from: number, to: edited[name]?.to ?? set[name] }
    }
    return toStored({ ...set, ...changes })
  })
  // Only now is it certain. A later write reads this after it has seen this one.
  if (typing) {
    const { edit } = typing
    for (const name of SET_NUMBERS) {
      if (edited[name]) edit[name] = edited[name]
      else delete edit[name]
    }
  }
  return stored
}

/**
 * Undoes what an edit stored of these numbers, and ends it for them. A set that was blank goes
 * back to that as a whole, unless it was confirmed meanwhile. A number that is someone else's by
 * now stays. Returns what is stored then.
 */
export async function putBackSet(
  id: number,
  edit: SetEdit,
  names: SetNumber[] = SET_NUMBERS,
): Promise<StoredSet | undefined> {
  let ended = names
  const stored = await db.transaction('rw', db.sets, async () => {
    const set = await db.sets.get(id)
    if (!set) return undefined

    const own = remainingEdit(edit, set)
    if (edit.reps?.to === 0) ended = SET_NUMBERS
    if (own.reps?.to === 0 && set.done) return toStored(set)
    const changes: Partial<Record<SetNumber, number>> = {}
    for (const name of ended) {
      const undo = own[name]
      if (undo) changes[name] = undo.to
    }
    await db.sets.update(id, changes)
    return toStored({ ...set, ...changes })
  })
  for (const name of ended) delete edit[name]
  return stored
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

// How many of the newest workouts to look through whole for the last time of an exercise.
const RECENT_WORKOUTS = 50

/**
 * For each of these exercises, its newest session in a finished workout that started before
 * this one. Exercises without any are left out. Reads none of this workout's own sets, so that
 * a live query of it doesn't run again for every digit that is typed in one.
 */
export function getLastSessions(
  workoutId: number,
  exerciseIds: number[],
): Promise<Map<number, Session>> {
  return db.transaction('r', db.workouts, db.sets, async () => {
    const sessions = new Map<number, Session>()
    const workout = await getWorkout(workoutId)
    if (!workout) return sessions

    const earlier = await db.workouts
      .where('startedAt')
      .below(workout.startedAt)
      .reverse()
      .filter(isFinished)
      .toArray()

    function find(exerciseId: number, sets: SetEntry[]) {
      const own = sets.filter((set) => set.done && set.exerciseId === exerciseId)
      const workoutIds = new Set(own.map((set) => set.workoutId))
      const last = earlier.find(({ id }) => workoutIds.has(id))
      if (!last) return
      sessions.set(exerciseId, {
        workoutId: last.id,
        date: last.startedAt,
        sets: own
          .filter((set) => set.workoutId === last.id)
          .sort((a, b) => a.order - b.order),
      })
    }

    const recent = await db.sets
      .where('workoutId')
      .anyOf(earlier.slice(0, RECENT_WORKOUTS).map(({ id }) => id))
      .toArray()
    for (const exerciseId of exerciseIds) find(exerciseId, recent)

    // What is left was not done for long, if ever, so it has few sets.
    const missing = exerciseIds.filter((id) => !sessions.has(id))
    if (missing.length === 0 || earlier.length <= RECENT_WORKOUTS) return sessions
    const ownKeys = new Set(await db.sets.where('workoutId').equals(workoutId).primaryKeys())
    for (const exerciseId of missing) {
      const keys = await db.sets.where('exerciseId').equals(exerciseId).primaryKeys()
      const sets = await db.sets.bulkGet(keys.filter((key) => !ownKeys.has(key)))
      find(
        exerciseId,
        sets.filter((set) => set !== undefined),
      )
    }
    return sessions
  })
}

const byName = (a: { name: string }, b: { name: string }) =>
  a.name.localeCompare(b.name, undefined, { sensitivity: 'base' })

/** Alphabetical, ignoring case. */
export async function listExercises(): Promise<Exercise[]> {
  return (await db.exercises.toArray()).sort(byName)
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

/** The note that is stored of an exercise, empty for none, and at which moment it was. */
export interface StoredNote {
  note: string
  at: number
}

/**
 * Changes an exercise's note to what `edit` returns for the one that is stored, or leaves it if
 * that is null. No other write can come in between. Returns what is stored then, or undefined if
 * there is no such exercise.
 */
export function editExerciseNote(
  id: number,
  edit: (stored: string) => string | null,
): Promise<StoredNote | undefined> {
  return db.transaction('rw', db.exercises, async () => {
    const exercise = await db.exercises.get(id)
    if (!exercise) return undefined

    const { note: stored = '', ...rest } = exercise
    const edited = edit(stored)
    const note = edited === null ? stored : trimNote(edited)
    if (note !== stored) await db.exercises.put(note ? { ...rest, note } : rest)
    return { note, at: nextMoment() }
  })
}

/** A blank note removes it. */
export async function setExerciseNote(id: number, note: string): Promise<void> {
  await editExerciseNote(id, () => note)
}

/** Alphabetical, ignoring case. */
export async function listRoutines(): Promise<Routine[]> {
  return (await db.routines.toArray()).sort(byName)
}

export function getRoutine(id: number): Promise<Routine | undefined> {
  return db.routines.get(id)
}

/** A refused routine name. The message is meant to be shown to the user. */
export class RoutineNameError extends Error {}

/** A routine as it is stored: the name trimmed, and each exercise once. */
const toRoutine = (name: string, exerciseIds: number[]): Omit<Routine, 'id'> => ({
  name: name.trim(),
  exerciseIds: [...new Set(exerciseIds)],
})

/**
 * Adds a routine, or replaces the one with the id. Exercises keep their order, each once.
 * Throws RoutineNameError for a blank or taken name.
 */
export async function saveRoutine({
  id,
  name,
  exerciseIds,
}: Omit<Routine, 'id'> & { id?: number }): Promise<number> {
  const trimmed = name.trim()
  if (!trimmed) throw new RoutineNameError('Enter a name')

  return db.transaction('rw', db.routines, async () => {
    const taken = normalizeName(trimmed)
    const routines = await db.routines.toArray()
    if (routines.some((other) => other.id !== id && normalizeName(other.name) === taken)) {
      throw new RoutineNameError('That routine already exists')
    }
    const routine = toRoutine(name, exerciseIds)
    return db.routines.put(id === undefined ? routine : { id, ...routine })
  })
}

export async function deleteRoutine(id: number): Promise<void> {
  await db.routines.delete(id)
}

/** Records' ids by name, as names are compared. */
const idsByName = (records: { id: number; name: string }[]) =>
  new Map(records.map(({ id, name }) => [normalizeName(name), id]))

/**
 * Adds the routines whose name is free. Must run inside a transaction on db.routines.
 * `exerciseIds` has every exercise that they name. Returns how many were added.
 */
async function addRoutines(
  routines: Backup['routines'],
  exerciseIds: Map<string, number>,
): Promise<number> {
  const taken = new Set((await db.routines.toArray()).map(({ name }) => normalizeName(name)))
  const missing = routines.filter(({ name }) => {
    if (taken.has(normalizeName(name))) return false
    taken.add(normalizeName(name))
    return true
  })
  await db.routines.bulkAdd(
    missing.map(({ name, exercises }) =>
      toRoutine(
        name,
        exercises.map((exercise) => requireId(exerciseIds, exercise)),
      ),
    ),
  )
  return missing.length
}

function requireId(ids: Map<string, number>, name: string): number {
  const id = ids.get(normalizeName(name))
  if (id === undefined) throw new Error('Exercise not found')
  return id
}

/** Adds "Push day", "Pull day" and "Leg day", except where the name is taken. */
export function addExampleRoutines(): Promise<void> {
  return db.transaction('rw', db.routines, db.exercises, async () => {
    await addRoutines(EXAMPLE_ROUTINES, idsByName(await db.exercises.toArray()))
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

/** Everything but the workout in progress, and exercises that nothing needs. */
export function createBackup(): Promise<Backup> {
  return db.transaction('r', db.tables, async () => {
    const [history, exercises, routines, unit] = await Promise.all([
      listHistory(),
      listExercises(),
      listRoutines(),
      getUnit(),
    ])
    const names = new Map(exercises.map(({ id, name }) => [id, name]))
    const workouts = history
      .reverse()
      .map(({ workout: { startedAt, finishedAt }, sets }) => ({
        startedAt,
        // The clock may have been set back meanwhile, which a backup is checked for.
        finishedAt: Math.max(startedAt, finishedAt!),
        sets: sets.flatMap(({ exerciseId, weightKg, reps }) => {
          const exercise = names.get(exerciseId)
          return exercise === undefined ? [] : [{ exercise, weightKg, reps }]
        }),
      }))
      .filter(({ sets }) => sets.length > 0)
    const savedRoutines = routines.map(({ name, exerciseIds }) => ({
      name,
      exercises: exerciseIds.flatMap((id) => names.get(id) ?? []),
    }))
    const used = new Set([
      ...workouts.flatMap(({ sets }) => sets.map(({ exercise }) => exercise)),
      ...savedRoutines.flatMap((routine) => routine.exercises),
    ])

    return {
      app: 'workout-tracker',
      format: 1,
      savedAt: Date.now(),
      unit,
      exercises: exercises
        .filter(({ name, custom, note }) => custom || note || used.has(name))
        .map(({ name, custom, note }) => (note ? { name, custom, note } : { name, custom })),
      routines: savedRoutines,
      workouts,
    }
  })
}

/**
 * Adds what is in the backup and not here yet, all of it or nothing. What is here stays as
 * it is: a workout counts as here if one started at the same time, even one in progress.
 * Weights and reps above the maximum, stored before there was one, are lowered to it. Returns
 * the number of workouts added and skipped, of sets lowered among those added, and of exercises,
 * routines and notes added.
 */
export function restoreBackup(backup: Backup): Promise<{
  added: number
  skipped: number
  lowered: number
  exercises: number
  routines: number
  notes: number
}> {
  return db.transaction('rw', db.tables, async () => {
    const exercises = await db.exercises.toArray()
    const exerciseIds = idsByName(exercises)
    const noted = new Set(exercises.filter(({ note }) => note).map(({ id }) => id))
    let notes = 0
    for (const { name, custom, note } of backup.exercises) {
      const id =
        exerciseIds.get(normalizeName(name)) ?? (await db.exercises.add({ name, custom }))
      exerciseIds.set(normalizeName(name), id)
      if (!note || noted.has(id)) continue
      await setExerciseNote(id, note)
      noted.add(id)
      notes++
    }

    const routines = await addRoutines(backup.routines, exerciseIds)

    const starts = new Set((await db.workouts.toArray()).map(({ startedAt }) => startedAt))
    if (starts.size === 0) await setUnit(backup.unit)
    const missing = backup.workouts.filter(({ startedAt }) => {
      if (starts.has(startedAt)) return false
      starts.add(startedAt)
      return true
    })
    const workoutIds = await db.workouts.bulkAdd(
      missing.map(({ startedAt, finishedAt }) => ({ startedAt, finishedAt })),
      { allKeys: true },
    )
    await db.sets.bulkAdd(
      missing.flatMap(({ sets }, index) =>
        sets.map(({ exercise, weightKg, reps }, position) => ({
          workoutId: workoutIds[index],
          exerciseId: requireId(exerciseIds, exercise),
          weightKg: Math.min(weightKg, MAX_AMOUNT),
          reps: Math.min(reps, MAX_AMOUNT),
          order: position + 1,
          done: true,
        })),
      ),
    )
    return {
      added: missing.length,
      skipped: backup.workouts.length - missing.length,
      lowered: missing
        .flatMap(({ sets }) => sets)
        .filter(({ weightKg, reps }) => Math.max(weightKg, reps) > MAX_AMOUNT).length,
      exercises: (await db.exercises.count()) - exercises.length,
      routines,
      notes,
    }
  })
}
