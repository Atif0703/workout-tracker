import { createContext, useCallback, useContext, useLayoutEffect, useRef } from 'react'

export interface ConfirmOptions {
  title: string
  description?: string
  /** Says what confirming does, such as "Delete workout". */
  confirmLabel: string
  /** The confirm button is red. */
  destructive?: boolean
}

/** Resolves to whether the user confirmed. */
export type Confirm = (options: ConfirmOptions) => Promise<boolean>

/** A question put to the user. `withdraw` answers it with false. */
export interface Question {
  answer: Promise<boolean>
  withdraw: () => void
}

export const ConfirmContext = createContext<(options: ConfirmOptions) => Question>(() => {
  throw new Error('useConfirm needs a ConfirmProvider above it')
})

/**
 * Asks the user to confirm something. Every question gets an answer: it is false on
 * Cancel and Escape, and when the component that asked has gone or goes. While one
 * question is open, later ones wait their turn.
 */
export function useConfirm(): Confirm {
  const ask = useContext(ConfirmContext)
  const mounted = useRef(false)
  const open = useRef(new Set<Question>())

  // A layout effect, so that the dialog never shows over the next screen.
  useLayoutEffect(() => {
    const questions = open.current
    mounted.current = true
    return () => {
      mounted.current = false
      for (const question of [...questions]) question.withdraw()
    }
  }, [])

  return useCallback(
    async (options) => {
      if (!mounted.current) return false
      const question = ask(options)
      open.current.add(question)
      const confirmed = await question.answer
      open.current.delete(question)
      return confirmed
    },
    [ask],
  )
}
