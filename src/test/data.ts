import { db } from '../db/db.ts'
import * as repo from '../db/repo.ts'
import { noteDrafts } from '../lib/noteDrafts.ts'
import { clearRests } from '../lib/restTimers.ts'
import { clearScrolls } from '../lib/scrollPositions.ts'

export async function resetDatabase() {
  await db.delete()
  await db.open()
  // Workout ids start again, so rest timers of earlier tests must go too.
  clearRests()
  noteDrafts.clear()
  // Every test's first page has the same router key.
  clearScrolls()
}

export async function exerciseId(name: string) {
  const found = (await repo.listExercises()).find((exercise) => exercise.name === name)
  if (!found) throw new Error(`No exercise named ${name}`)
  return found.id
}

/** A finished workout with one done set per [exercise name, weightKg, reps]. */
export async function finishedWorkout(sets: [string, number, number][]) {
  const workoutId = await repo.startWorkout()
  for (const [name, weightKg, reps] of sets) {
    const id = await repo.addSet(workoutId, await exerciseId(name))
    await repo.updateSet(id, { weightKg, reps, done: true })
  }
  await repo.finishWorkout(workoutId)
  return workoutId
}
