import type { Session, SetEntry } from '../types.ts'

/** Epley estimated one-rep max. */
export function estimate1RM(weightKg: number, reps: number): number {
  if (reps <= 0) return 0
  if (reps === 1) return weightKg
  // Same as weightKg * (1 + reps / 30), but dividing last keeps equal estimates exactly equal.
  return (weightKg * (30 + reps)) / 30
}

/** The set with the highest estimated 1RM; more reps wins a tie. */
export function bestSet(sets: SetEntry[]): SetEntry | null {
  let best: SetEntry | null = null
  for (const set of sets) {
    if (best === null) {
      best = set
      continue
    }
    const difference = estimate1RM(set.weightKg, set.reps) - estimate1RM(best.weightKg, best.reps)
    if (difference > 0 || (difference === 0 && set.reps > best.reps)) best = set
  }
  return best
}

/**
 * One point per session, oldest first. Plots estimated 1RM in kg, or reps when
 * no set carries any weight (bodyweight exercises). Sessions without weight have no
 * 1RM to estimate, so among others they are left out.
 */
export function progressSeries(sessions: Session[]): {
  metric: 'e1rm' | 'reps'
  points: { date: number; value: number }[]
  /** How many sessions were left out, if any. */
  leftOut?: number
} {
  const allSets = sessions.flatMap((session) => session.sets)
  const bodyweight = allSets.length > 0 && allSets.every((set) => set.weightKg === 0)
  const metric = bodyweight ? 'reps' : 'e1rm'

  const isLeftOut = ({ sets }: Session) =>
    !bodyweight && sets.length > 0 && sets.every((set) => set.weightKg === 0)
  const leftOut = sessions.filter(isLeftOut).length

  const points = sessions
    .filter((session) => !isLeftOut(session))
    .flatMap((session) => {
      const best = bestSet(session.sets)
      if (best === null) return []
      const value = bodyweight ? best.reps : estimate1RM(best.weightKg, best.reps)
      return [{ date: session.date, value }]
    })
    .sort((a, b) => a.date - b.date)

  return { metric, points, leftOut: leftOut || undefined }
}
