/** How long, in ms, after a tap another one may still be part of a double tap. */
export const DOUBLE_TAP_TIME = 500
// How close, in pixels, the two taps of a double tap land.
const SAME_PLACE = 40

export interface Tap {
  x: number
  y: number
  /** When it was made, not when it is handled: a busy app may get to it much later. */
  time: number
}

/** Null for a click made with the keyboard, which has no place. */
export function toTap(click: MouseEvent): Tap | null {
  if (click.detail === 0) return null
  return { x: click.clientX, y: click.clientY, time: click.timeStamp }
}

export const isSamePlace = (a: Tap | null, b: Tap | null) =>
  a !== null && b !== null && Math.hypot(a.x - b.x, a.y - b.y) < SAME_PLACE

/**
 * Returns a function to give every click on a kind of button. It says whether the click
 * is a double tap's second one, which may land on a button that has only just moved or
 * changed under the finger.
 */
export function createDoubleTapGuard() {
  let last: Tap | null = null

  return (click: MouseEvent): boolean => {
    const previous = last
    const tap = toTap(click)
    last = tap
    return isSamePlace(tap, previous) && tap!.time - previous!.time < DOUBLE_TAP_TIME
  }
}
