import { useRef, type KeyboardEvent, type MouseEvent } from 'react'

/** A set whose field was given a text that can't be stored, as seen by the buttons near it. */
export interface Refusal {
  /** Whether a field still holds such a text. */
  isHeld: () => boolean
  /** When a field with such a text was left, on the clock of event.timeStamp. Null once told. */
  leftAt: () => number | null
  /** Leaves the field, which shows the number that the set has, and says so. */
  tell: () => void
  /** Brings the field into view. */
  show: () => void
}

// How long, in ms, after leaving a field a click may be part of the same action.
const SAME_ACTION = 500

/**
 * For a button that goes by the numbers of a set. Pressing it takes the focus from a field, and
 * a refused text gives way to the old number: the same press must not act on that unseen.
 */
export function useRefusalGuard(find: () => Refusal | null) {
  /** Whether such a text was there when the press in progress began. Null without a press. */
  const press = useRef<boolean | null>(null)
  const begin = () => {
    press.current = find()?.isHeld() ?? false
  }

  return {
    pressProps: {
      onPointerDown: begin,
      onPointerCancel: () => {
        press.current = null
      },
      onKeyDown: (event: KeyboardEvent) => {
        if (event.key === 'Enter' || event.key === ' ') begin()
      },
    },
    /** Whether this click is the first to come upon a refused text, which it then tells of. */
    isFirstClick(click: MouseEvent) {
      const began = press.current
      press.current = null
      const refusal = find()
      if (!refusal) return false

      // A screen reader may click without a press, having moved the focus just before.
      const leftAt = refusal.leftAt()
      const wasJustLeft = leftAt !== null && click.timeStamp - leftAt < SAME_ACTION
      if (!refusal.isHeld() && !(began ?? wasJustLeft)) return false
      refusal.tell()
      return true
    },
  }
}
