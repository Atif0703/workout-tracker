export type Unit = 'kg' | 'lb'

export interface Exercise {
  id: number
  name: string
  custom: boolean
  /** Never blank. */
  note?: string
}

export interface Routine {
  id: number
  name: string
  /** In order, each once. An exercise may no longer exist. */
  exerciseIds: number[]
}

export interface Workout {
  id: number
  startedAt: number
  finishedAt: number | null
}

export interface SetEntry {
  id: number
  workoutId: number
  exerciseId: number
  weightKg: number
  reps: number
  order: number
  done: boolean
}

export interface Session {
  workoutId: number
  date: number
  sets: SetEntry[]
}
