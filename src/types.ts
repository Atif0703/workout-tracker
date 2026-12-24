export type Unit = 'kg' | 'lb'

export interface Exercise {
  id: number
  name: string
  custom: boolean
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
