import { createContext, useContext } from 'react'

export const DoubleTapContext = createContext<(click: MouseEvent) => void>(() => {})

/**
 * Returns a function to give a click that moves or changes what is under the finger. If it
 * turns out to be the first tap of a double tap, the second one then does nothing, on any
 * control or screen.
 */
export const useIgnoreDoubleTap = () => useContext(DoubleTapContext)
