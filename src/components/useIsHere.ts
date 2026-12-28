import { useCallback, useLayoutEffect, useRef } from 'react'

/**
 * Returns a function that tells whether the screen is still there: one that was left while it
 * worked must not navigate.
 */
export function useIsHere() {
  const mounted = useRef(false)
  // A layout effect, so that it already counts for what the next screen's own do.
  useLayoutEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])
  return useCallback(() => mounted.current, [])
}
