import { useEffect, type ReactNode } from 'react'
import { focusTitle, isFocusLost } from '../lib/focus.ts'

/** The screen's heading. Takes the focus when what had it went with the last screen. */
export function ScreenTitle({ children }: { children: ReactNode }) {
  useEffect(() => {
    if (isFocusLost()) focusTitle()
  }, [])

  return (
    <h1
      tabIndex={-1}
      className="font-display text-4xl leading-none font-extrabold wrap-anywhere"
    >
      {children}
    </h1>
  )
}
