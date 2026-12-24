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

/** Whether a tap repeats an earlier one: the second of a double tap. */
export const isDoubleTap = (first: Tap | null, second: Tap | null) =>
  isSamePlace(first, second) && second!.time - first!.time < DOUBLE_TAP_TIME

/**
 * Returns a function to give every click on one button, which says whether it repeats the
 * one before. For a button that changes what it does but stays where it is: a double tap
 * that would press two controls is taken care of by DoubleTapProvider.
 */
export function createDoubleTapGuard() {
  let last: Tap | null = null

  return (click: MouseEvent): boolean => {
    const previous = last
    last = toTap(click)
    return isDoubleTap(previous, last)
  }
}
