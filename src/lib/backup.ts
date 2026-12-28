import type { Unit } from '../types.ts'
import { localDay } from './format.ts'
import { normalizeName } from './names.ts'
import { MAX_AMOUNT } from './validate.ts'

/** What a backup file holds. Exercises go by name, as their ids differ between devices. */
export interface Backup {
  app: 'workout-tracker'
  format: 1
  savedAt: number
  unit: Unit
  exercises: { name: string; custom: boolean; note?: string }[]
  routines: { name: string; exercises: string[] }[]
  /** Finished workouts, oldest first, with their done sets in workout order. */
  workouts: {
    startedAt: number
    finishedAt: number
    sets: { exercise: string; weightKg: number; reps: number }[]
  }[]
}

/** A refused backup file. The message is meant to be shown to the user. */
export class BackupError extends Error {}

const FORMAT = 1
// Decades of training: a set takes some 50 bytes.
const MAX_BYTES = 20 * 1024 * 1024
// How long the lists may be: far beyond what anyone could enter.
const MAX_WORKOUTS = 100_000
const MAX_ENTRIES = 10_000
/** The latest time that a Date can hold. */
const MAX_TIME = 8.64e15
// How the app's own files start, to recognize one that was cut off.
const OWN_START = /^\s*\{\s*"app"\s*:\s*"workout-tracker"/

const foreign = () => new BackupError("This isn't a Workout Tracker backup file.")
const tooBig = () => new BackupError('This file is too big to be a backup.')
const damaged = () => new BackupError("This backup file is damaged, so it can't be restored.")

/** Throws unless the condition holds. */
function check(condition: boolean): asserts condition {
  if (!condition) throw damaged()
}

type Fields = Record<string, unknown>

const isObject = (value: unknown): value is Fields =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

function toObject(value: unknown): Fields {
  check(isObject(value))
  return value
}

function toList(value: unknown, most = MAX_ENTRIES): unknown[] {
  check(Array.isArray(value))
  if (value.length > most) throw tooBig()
  return value
}

function toName(value: unknown): string {
  check(typeof value === 'string' && value.trim() !== '')
  return value.trim()
}

function toTime(value: unknown): number {
  check(Number.isInteger(value) && (value as number) >= 0 && (value as number) <= MAX_TIME)
  return value as number
}

function toExercise(value: unknown): Backup['exercises'][number] {
  const { name, custom, note = '' } = toObject(value)
  check(typeof custom === 'boolean' && typeof note === 'string')
  const exercise = { name: toName(name), custom }
  return note.trim() ? { ...exercise, note: note.trim() } : exercise
}

/**
 * The same limits as parseSet has for what is typed. A number above the maximum is lowered to
 * it, not refused: it may have been stored before there was one, and the app must be able to
 * restore its own backups.
 */
function toSet(value: unknown, toListed: (name: unknown) => string) {
  const { exercise, weightKg, reps } = toObject(value)
  check(typeof weightKg === 'number' && Number.isFinite(weightKg) && weightKg >= 0)
  check(typeof reps === 'number' && Number.isSafeInteger(reps) && reps >= 1)
  return {
    exercise: toListed(exercise),
    weightKg: Math.min(weightKg, MAX_AMOUNT),
    reps: Math.min(reps, MAX_AMOUNT),
  }
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch {
    throw OWN_START.test(text) ? damaged() : foreign()
  }
}

/** Checks all of a backup file's text. Throws a BackupError if anything is wrong with it. */
export function parseBackup(text: string): Backup {
  const file = parseJson(text)
  if (!isObject(file) || file.app !== 'workout-tracker') throw foreign()
  if (typeof file.format === 'number' && file.format > FORMAT) {
    throw new BackupError(
      'This backup was made by a newer version of the app. Close the app fully, open it again to update it, then try again.',
    )
  }
  check(file.format === FORMAT)
  const { unit } = file
  check(unit === 'kg' || unit === 'lb')

  const exercises = toList(file.exercises).map(toExercise)
  const listed = new Set(exercises.map(({ name }) => normalizeName(name)))
  const toListed = (value: unknown) => {
    const name = toName(value)
    check(listed.has(normalizeName(name)))
    return name
  }

  return {
    app: 'workout-tracker',
    format: FORMAT,
    savedAt: toTime(file.savedAt),
    unit,
    exercises,
    routines: toList(file.routines).map((value) => {
      const routine = toObject(value)
      return { name: toName(routine.name), exercises: toList(routine.exercises).map(toListed) }
    }),
    workouts: toList(file.workouts, MAX_WORKOUTS).map((value) => {
      const workout = toObject(value)
      const startedAt = toTime(workout.startedAt)
      const finishedAt = toTime(workout.finishedAt)
      const sets = toList(workout.sets).map((set) => toSet(set, toListed))
      check(finishedAt >= startedAt && sets.length > 0)
      return { startedAt, finishedAt, sets }
    }),
  }
}

export function backupFile(backup: Backup): File {
  const name = `workout-tracker-backup-${localDay(backup.savedAt)}.json`
  return new File([JSON.stringify(backup)], name, { type: 'application/json' })
}

/** Reads a file that the user chose. Throws a BackupError if it is not a good backup. */
export async function readBackup(file: File): Promise<Backup> {
  if (file.size > MAX_BYTES) throw tooBig()
  return parseBackup(await file.text())
}
