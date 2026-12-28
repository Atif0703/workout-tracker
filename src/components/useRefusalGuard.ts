import { useRef, type KeyboardEvent, type MouseEvent, type PointerEvent } from 'react'
import { DOUBLE_TAP_TIME } from '../lib/doubleTap.ts'

/** A set whose field was given a text that can't be stored, as seen by the buttons near it. */
export interface Refusal {
  /** Whether a field still holds such a text. */
  isHeld: () => boolean
  /** When a field with such a text was left, on the clock of event.timeStamp. Null once told. */
  leftAt: () => number | null
  /** When a button told of it, on the same clock. Null if none has. */
  toldAt: () => number | null
  /** Leaves the field, which shows the number that the set has, and says so. `now` is toldAt. */
  tell: (now: number) => void
  /** Brings the field into view. */
  show: () => void
}

/**
 * What a click has come upon: a refused text that it is the first to tell of, or a message so
 * new that the user can't have read it. Null if nothing is in the way.
 */
type Finding = 'refused' | 'just told' | null

// How long, in ms, after leaving a field a click may be part of the same action.
const SAME_ACTION = 500

/**
 * For a button that goes by the numbers of a set. Pressing it takes the focus from a field, and
 * a refused text gives way to the old number: neither that press nor the second tap of a double
 * tap must act on that unseen.
 */
export function useRefusalGuard(find: () => Refusal | null) {
  /** Whether such a text was there when the press in progress began. Null without a press. */
  const press = useRef<boolean | null>(null)
  const begin = () => {
    press.current = find()?.isHeld() ?? false
  }
  const forget = () => {
    press.current = null
  }

  /** A press that ends off the button makes no click, and says nothing about a later one. */
  function beginPointer({ currentTarget: button }: PointerEvent) {
    begin()
    const end = (event: globalThis.PointerEvent) => {
      // A touch belongs to where it began, wherever the finger is lifted.
      const { left, right, top, bottom } = button.getBoundingClientRect()
      const { clientX: x, clientY: y } = event
      const isInside =
        event.pointerType === 'touch'
          ? x >= left && x <= right && y >= top && y <= bottom
          : button.contains(event.target as Node)
      if (!isInside) forget()
    }
    button.ownerDocument.addEventListener('pointerup', end, { capture: true, once: true })
  }

  return {
    pressProps: {
      onPointerDown: beginPointer,
      onPointerCancel: forget,
      onKeyDown: (event: KeyboardEvent) => {
        if (event.key !== 'Enter' && event.key !== ' ') return
        // A key held down is one press, not a click for every repeat.
        if (event.repeat) event.preventDefault()
        else begin()
      },
      onBlur: forget,
    },
    /** Call on a click, before acting on it. Tells of a refused text. */
    check(click: MouseEvent): Finding {
      const began = press.current
      forget()
      const refusal = find()
      if (!refusal) return null

      // A screen reader may click without a press, having moved the focus just before.
      const leftAt = refusal.leftAt()
      const wasJustLeft = leftAt !== null && click.timeStamp - leftAt < SAME_ACTION
      if (refusal.isHeld() || (began ?? wasJustLeft)) {
        // Not when the tap was made: a busy app may show the message much later.
        refusal.tell(performance.now())
        return 'refused'
      }
      // Counted from the message, not from the last tap, or quick taps would never get through.
      const toldAt = refusal.toldAt()
      return toldAt !== null && click.timeStamp - toldAt < DOUBLE_TAP_TIME ? 'just told' : null
    },
  }
}
