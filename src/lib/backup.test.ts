import { describe, expect, it, vi } from 'vitest'
import { BackupError, backupFile, parseBackup, readBackup, type Backup } from './backup.ts'
import { MAX_NOTE } from './validate.ts'

const BACKUP: Backup = {
  app: 'workout-tracker',
  format: 1,
  savedAt: 5000,
  unit: 'lb',
  exercises: [
    { name: 'Squat', custom: false },
    { name: 'Développé "incliné"', custom: true, note: 'Seat 4\nSlow' },
  ],
  routines: [
    { name: 'Push day', exercises: ['Développé "incliné"', 'Squat'] },
    { name: 'Empty', exercises: [] },
  ],
  workouts: [
    {
      startedAt: 1000,
      finishedAt: 2000,
      sets: [
        { exercise: 'Squat', weightKg: 61.23501, reps: 5 },
        { exercise: 'Développé "incliné"', weightKg: 0, reps: 12 },
      ],
    },
  ],
}

const DAMAGED = "This backup file is damaged, so it can't be restored."
const FOREIGN = "This isn't a Workout Tracker backup file."
const NEWER =
  'This backup was made by a newer version of the app. Close the app fully, open it again to update it, then try again.'

/** The backup's text, with the value at a path such as "workouts.0.sets" replaced. */
function withValue(path: string, value: unknown) {
  const copy = structuredClone(BACKUP)
  const keys = path.split('.')
  const last = keys.pop()!
  // oxlint-disable-next-line typescript/no-explicit-any
  const parent = keys.reduce((object: any, key) => object[key], copy)
  parent[last] = value
  return JSON.stringify(copy)
}

describe('parseBackup', () => {
  it('reads back what was saved', () => {
    expect(parseBackup(JSON.stringify(BACKUP))).toEqual(BACKUP)
  })

  it('drops what it does not know, and trims names', () => {
    const text = withValue('exercises.0', { name: ' Squat ', custom: false, id: 9, note: '  ' })

    expect(parseBackup(text)).toEqual(BACKUP)
  })

  it('matches references to listed exercises ignoring case and outer spaces', () => {
    expect(() => parseBackup(withValue('routines.0.exercises', [' SQUAT']))).not.toThrow()
  })

  it.each([
    '',
    'date,start_time,exercise\r\n',
    '[]',
    'null',
    '"workout-tracker"',
    '{}',
    '{"app":"other","format":1}',
    '{"app":"other","format":',
    '<img src=x onerror=alert(1)>',
  ])('refuses %j as not a backup', (text) => {
    expect(() => parseBackup(text)).toThrow(new BackupError(FOREIGN))
  })

  it.each([10, 40, 200])('calls one cut off %i characters before its end damaged', (missing) => {
    expect(() => parseBackup(JSON.stringify(BACKUP).slice(0, -missing))).toThrow(
      new BackupError(DAMAGED),
    )
  })

  it('refuses one of a newer version, whatever is in it', () => {
    const text = '{"app":"workout-tracker","format":2,"things":[]}'

    expect(() => parseBackup(text)).toThrow(new BackupError(NEWER))
  })

  it.each<[string, unknown]>([
    ['format', undefined],
    ['format', '1'],
    ['format', 0],
    ['format', 0.5],
    ['savedAt', 'today'],
    ['unit', 'stone'],
    ['exercises', undefined],
    ['exercises', {}],
    ['exercises.0', null],
    ['exercises.0.name', '  '],
    ['exercises.0.name', 5],
    ['exercises.0.custom', 'no'],
    ['exercises.0.note', 5],
    ['routines', null],
    ['routines.0', []],
    ['routines.0.name', ''],
    ['routines.0.exercises', 'Squat'],
    ['routines.0.exercises.0', 'Unlisted'],
    ['routines.0.exercises.0', 5],
    ['workouts', 'none'],
    ['workouts.0', 3],
    ['workouts.0.startedAt', null],
    ['workouts.0.startedAt', -1],
    ['workouts.0.startedAt', 1.5],
    ['workouts.0.startedAt', 2001],
    ['workouts.0.finishedAt', null],
    ['workouts.0.finishedAt', 8.64e15 + 1],
    ['workouts.0.sets', undefined],
    ['workouts.0.sets', []],
    ['workouts.0.sets.0', null],
    ['workouts.0.sets.0.exercise', 'Unlisted'],
    ['workouts.0.sets.0.weightKg', -1],
    ['workouts.0.sets.0.weightKg', null],
    ['workouts.0.sets.0.weightKg', '60'],
    ['workouts.0.sets.0.reps', 0],
    ['workouts.0.sets.0.reps', 2.5],
    ['workouts.0.sets.0.reps', 2 ** 53],
  ])('calls one with %s as %j damaged', (path, value) => {
    expect(() => parseBackup(withValue(path, value))).toThrow(new BackupError(DAMAGED))
  })

  it('refuses a number too large to be one', () => {
    const text = JSON.stringify(BACKUP).replace('61.23501', '1e999')

    expect(() => parseBackup(text)).toThrow(new BackupError(DAMAGED))
  })
})

describe('limits', () => {
  const TOO_BIG = new BackupError('This file is too big to be a backup.')
  const times = (count: number, value: unknown) => Array.from({ length: count }, () => value)

  it.each<[string, number, unknown]>([
    ['exercises', 10_000, BACKUP.exercises[0]],
    ['routines', 10_000, BACKUP.routines[1]],
    ['routines.0.exercises', 10_000, 'Squat'],
    ['workouts', 100_000, BACKUP.workouts[0]],
    ['workouts.0.sets', 10_000, BACKUP.workouts[0].sets[0]],
  ])('refuses %s with more than %i entries', (path, most, value) => {
    expect(() => parseBackup(withValue(path, times(most + 1, value)))).toThrow(TOO_BIG)
  })

  it('checks the length before what is listed', () => {
    expect(() => parseBackup(withValue('workouts', times(100_001, null)))).toThrow(TOO_BIG)
  })

  it('takes a note as long as can be typed, and no longer', () => {
    const longest = 'é'.repeat(MAX_NOTE)
    const read = (note: string) => parseBackup(withValue('exercises.1.note', note)).exercises[1].note

    expect(read(` ${longest}\n`)).toBe(longest)
    expect(() => read(`${longest}é`)).toThrow(new BackupError(DAMAGED))
  })

  // Stored before there was a limit to what can be typed. Restoring lowers and reports it.
  it('accepts a weight or reps above what can be typed', () => {
    const set = { exercise: 'Squat', weightKg: 123_456.5, reps: 20_000 }

    expect(parseBackup(withValue('workouts.0.sets.0', set)).workouts[0].sets[0]).toEqual(set)
  })
})

describe('the file', () => {
  it('is named for the local day it was saved, and can be read back', async () => {
    // Just after midnight here, so still the day before in UTC.
    const savedAt = new Date(2026, 11, 28, 0, 30).getTime()
    const file = backupFile({ ...BACKUP, savedAt })

    expect(file.name).toBe('workout-tracker-backup-2026-12-28.json')
    expect(file.type).toBe('application/json')
    expect(await readBackup(file)).toEqual({ ...BACKUP, savedAt })
  })

  it('is refused unread if it is huge', async () => {
    const file = backupFile(BACKUP)
    Object.defineProperty(file, 'size', { value: 20 * 1024 * 1024 + 1 })
    const read = vi.spyOn(file, 'text')

    await expect(readBackup(file)).rejects.toThrow(
      new BackupError('This file is too big to be a backup.'),
    )
    expect(read).not.toHaveBeenCalled()
  })
})
