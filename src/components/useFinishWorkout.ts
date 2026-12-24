import * as repo from '../db/repo.ts'
import { clearRest } from '../lib/restTimers.ts'
import type { SetEntry } from '../types.ts'
import { useConfirm, type ConfirmOptions } from './useConfirm.ts'

/** What to ask before finishing a workout with these sets, if anything. */
function finishQuestion(sets: SetEntry[], name: string): ConfirmOptions | null {
  if (!sets.some((set) => set.done)) {
    return {
      title: 'Discard workout?',
      description: `No sets are confirmed, so ${name} will be discarded.`,
      confirmLabel: 'Discard workout',
      destructive: true,
    }
  }
  if (sets.every((set) => set.done)) return null
  return {
    title: 'Finish workout?',
    description: 'Sets you have not confirmed will be removed.',
    confirmLabel: 'Finish',
  }
}

interface Options {
  /** What the question calls the workout. */
  name?: string
  /** Runs once nothing is left to ask, just before the workout is finished. */
  onFinishing?: () => void
}

/**
 * Finishes a workout, asking first if sets would be lost. Resolves to false if the user
 * refused, and rejects if it could not be done.
 */
export function useFinishWorkout() {
  const confirm = useConfirm()

  return async (id: number, { name = 'this workout', onFinishing }: Options = {}) => {
    const question = finishQuestion(await repo.getWorkoutSets(id), name)
    if (question && !(await confirm(question))) return false

    onFinishing?.()
    await repo.finishWorkout(id)
    clearRest(id)
    return true
  }
}
