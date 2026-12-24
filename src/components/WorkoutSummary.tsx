import type { SetEntry } from '../types.ts'

interface Props {
  /** A workout's done sets, in workout order. */
  sets: SetEntry[]
  /** Exercise names by id. */
  names: Map<number, string>
}

/** What was trained: the exercises and the number of sets. */
export function WorkoutSummary({ sets, names }: Props) {
  const exercises = [...new Set(sets.map((set) => names.get(set.exerciseId)))]

  return (
    <>
      {exercises.length > 0 && <p>{exercises.join(', ')}</p>}
      <p className="text-sm text-muted-foreground tabular-nums">
        {sets.length} {sets.length === 1 ? 'set' : 'sets'}
      </p>
    </>
  )
}
