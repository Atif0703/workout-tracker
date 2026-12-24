// How far down a screen was when it was left, by the router key of that visit, so
// that going back returns there. Kept in memory only.
const positions = new Map<string, number>()

export const saveScroll = (visit: string, top: number) => void positions.set(visit, top)

/** Returns the saved position, if any, and forgets it. */
export function takeScroll(visit: string): number | undefined {
  const top = positions.get(visit)
  positions.delete(visit)
  return top
}

export const clearScrolls = () => positions.clear()
