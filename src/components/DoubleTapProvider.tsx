import { useCallback, useEffect, useRef, type ReactNode } from 'react'
import { isDoubleTap, toTap, type Tap } from '../lib/doubleTap.ts'
import { DoubleTapContext } from './useIgnoreDoubleTap.ts'

/** Stops the second taps that useIgnoreDoubleTap is about, before anything sees them. */
export function DoubleTapProvider({ children }: { children: ReactNode }) {
  const first = useRef<Tap | null>(null)

  useEffect(() => {
    let isPressStopped = false

    function stop(event: MouseEvent) {
      event.preventDefault()
      event.stopPropagation()
    }

    // Focuses a field, which opens the keyboard, before there is a click. On a touch screen
    // it is only sent once the finger is lifted, right before the click.
    function press(event: MouseEvent) {
      isPressStopped = isDoubleTap(first.current, toTap(event))
      if (isPressStopped) stop(event)
    }

    function click(event: MouseEvent) {
      const tap = toTap(event)
      // A press and its click go together, even if the time runs out between them.
      const isStopped = tap !== null && (isPressStopped || isDoubleTap(first.current, tap))
      isPressStopped = false
      if (!isStopped) return
      stop(event)
      // A third tap in the same rhythm is no more deliberate.
      first.current = tap
    }

    document.addEventListener('mousedown', press, true)
    document.addEventListener('click', click, true)
    return () => {
      document.removeEventListener('mousedown', press, true)
      document.removeEventListener('click', click, true)
    }
  }, [])

  const ignoreDoubleTap = useCallback((click: MouseEvent) => {
    first.current = toTap(click)
  }, [])

  return <DoubleTapContext value={ignoreDoubleTap}>{children}</DoubleTapContext>
}
