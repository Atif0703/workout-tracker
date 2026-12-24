// When each workout's current rest began. Kept in memory only: it outlives the
// workout screen, so leaving and returning doesn't lose the rest, but not the app.
const starts = new Map<number, number>()

export const getRestStart = (workoutId: number) => starts.get(workoutId) ?? null

export const startRest = (workoutId: number, time: number) => void starts.set(workoutId, time)

/** For a dismissed timer, or a workout that has ended. */
export const clearRest = (workoutId: number) => void starts.delete(workoutId)

export const clearRests = () => starts.clear()
