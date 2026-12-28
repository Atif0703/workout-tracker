import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { isFocusLost } from '../lib/focus.ts'

/**
 * For work that a control starts and that can't be started again meanwhile. While `busy`, the
 * screen disables that control, which takes its focus: it gets that back in the end.
 */
export function useBusy() {
  const [busy, setBusy] = useState(false)
  // Set at once, unlike state, so that a double tap can't start it twice.
  const working = useRef(false)
  const mounted = useRef(false)

  // A layout effect, so that it already counts for what the next screen's own do.
  useLayoutEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])

  const control = useRef<HTMLElement | null>(null)
  useEffect(() => {
    if (busy || !control.current) return
    if (isFocusLost()) control.current.focus({ preventScroll: true })
    control.current = null
  }, [busy])

  /**
   * Does the work, unless some is being done. It is given a function that tells whether the
   * screen is still there, as one that was left must not navigate.
   */
  async function run(
    pressed: HTMLElement | null,
    work: (isHere: () => boolean) => Promise<unknown>,
  ) {
    if (working.current) return
    working.current = true
    control.current = pressed
    setBusy(true)
    try {
      await work(() => mounted.current)
    } finally {
      working.current = false
      setBusy(false)
    }
  }

  return { busy, run }
}
