import { Dexie, type EntityTable } from 'dexie'
import type { Exercise, SetEntry, Unit, Workout } from '../types.ts'
import { BUILT_IN_EXERCISES } from './seed.ts'

export const db = new Dexie('workout-tracker') as Dexie & {
  exercises: EntityTable<Exercise, 'id'>
  workouts: EntityTable<Workout, 'id'>
  sets: EntityTable<SetEntry, 'id'>
  settings: EntityTable<{ key: 'unit'; value: Unit }, 'key'>
}

db.version(1).stores({
  exercises: '++id',
  workouts: '++id, startedAt',
  sets: '++id, workoutId, exerciseId',
  settings: 'key',
})

// Runs only when the database is first created, so reopening never seeds twice.
db.on('populate', (transaction) =>
  transaction
    .table('exercises')
    .bulkAdd(BUILT_IN_EXERCISES.map((name) => ({ name, custom: false }))),
)
