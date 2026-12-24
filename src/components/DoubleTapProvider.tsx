import { useEffect, type ReactNode } from 'react'
import { isDoubleTap, toTap, type Tap } from '../lib/doubleTap.ts'

// Only what is pressed as a whole: in the chart, which picks the point nearest to a tap,
// tapping from point to point is one control's business.
const CONTROLS = 'a[href], button, input, select, textarea, label, summary'
const TEXT_FIELDS = 'textarea, input:not([type="checkbox"], [type="radio"])'

/** The control that a click on this acts on, if any. A label acts on its input. */
function controlOf(target: EventTarget | null): Element | null {
  const control = target instanceof Element ? target.closest(CONTROLS) : null
  return control instanceof HTMLLabelElement ? (control.control ?? control) : control
}

/**
 * Keeps the second tap of a double tap from pressing a different control from the first,
 * anywhere in the app: the first may have closed, moved or replaced what was there. On the
 * same control it counts, so where a repeat would do harm that control sees to it itself.
 */
export function DoubleTapProvider({ children }: { children: ReactNode }) {
  useEffect(() => {
    /** The last tap that was let through, and what it acted on. */
    let first: { tap: Tap; control: Element | null } | null = null
    let isPressStopped = false

    function isStray(event: MouseEvent) {
      // A tap that hit nothing changed nothing, and the next one may be better aimed.
      if (!first?.control || !isDoubleTap(first.tap, toTap(event))) return false
      const control = controlOf(event.target)
      if (control === first.control) return false
      // Going from field to field is quick, and near their edges the taps are close. That is
      // deliberate if nothing has moved.
      const { x, y } = first.tap
      const isFieldToField = first.control.matches(TEXT_FIELDS) && control?.matches(TEXT_FIELDS)
      return !(isFieldToField && controlOf(document.elementFromPoint(x, y)) === first.control)
    }

    function stop(event: MouseEvent) {
      event.preventDefault()
      event.stopPropagation()
    }

    // Focuses a field, which opens the keyboard, before there is a click. On a touch screen
    // it is only sent once the finger is lifted, right before the click.
    function press(event: MouseEvent) {
      isPressStopped = isStray(event)
      if (isPressStopped) stop(event)
    }

    function click(event: MouseEvent) {
      const tap = toTap(event)
      // The keyboard's, or a script's.
      if (!tap) return
      // A press and its click go together, even if the time runs out between them.
      const isStopped = isPressStopped || isStray(event)
      isPressStopped = false
      if (isStopped) {
        stop(event)
        // A third tap in the same rhythm is no more deliberate.
        first!.tap = tap
      } else {
        first = { tap, control: controlOf(event.target) }
      }
    }

    document.addEventListener('mousedown', press, true)
    document.addEventListener('click', click, true)
    return () => {
      document.removeEventListener('mousedown', press, true)
      document.removeEventListener('click', click, true)
    }
  }, [])

  return children
}
