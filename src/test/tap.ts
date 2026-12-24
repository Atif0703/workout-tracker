import { act, fireEvent } from '@testing-library/react'

interface Tap {
  x?: number
  y?: number
  /** When it was made, in ms on the clock of event.timeStamp. */
  time: number
}

/**
 * A click from a finger, at a place and time. fireEvent.click alone is like the keyboard's.
 * Returns whether the click was let through.
 */
export function tapAt(element: HTMLElement, { x = 300, y = 200, time }: Tap) {
  const click = new MouseEvent('click', {
    bubbles: true,
    cancelable: true,
    detail: 1,
    clientX: x,
    clientY: y,
  })
  Object.defineProperty(click, 'timeStamp', { value: time })
  return fireEvent(element, click)
}

/** Longer than two taps can be apart and still count as a double tap. */
export const pause = () => act(() => new Promise((resolve) => setTimeout(resolve, 600)))
