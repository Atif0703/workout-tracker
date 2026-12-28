import { useEffect, useRef, useState } from 'react'
import { isFocusLost } from '../lib/focus.ts'
import { useIsHere } from './useIsHere.ts'

/**
 * For work that a control starts and that can't be started again meanwhile. While `busy`, the
 * screen disables that control, which takes its focus: it gets that back in the end.
 */
export function useBusy() {
  const [busy, setBusy] = useState(false)
  // Set at once, unlike state, so that a double tap can't start it twice.
  const working = useRef(false)
  const isHere = useIsHere()

  const control = useRef<HTMLElement | null>(null)
  useEffect(() => {
    if (busy || !control.current) return
    if (isFocusLost()) control.current.focus({ preventScroll: true })
    control.current = null
  }, [busy])

  /**
   * Does the work, unless some is being done. It is given the function of useIsHere.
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
      await work(isHere)
    } finally {
      working.current = false
      setBusy(false)
    }
  }

  return { busy, run }
}
