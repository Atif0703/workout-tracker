import { useIsPresent } from 'motion/react'
import * as m from 'motion/react-m'
import type { ReactNode } from 'react'

/**
 * A set's place in the list, inside AnimatePresence. That makes a deleted one inert while
 * it fades out; aria-hidden also keeps it from screen readers that don't know inert.
 */
export function SetItem({ children }: { children: ReactNode }) {
  const isPresent = useIsPresent()

  return (
    <m.li
      className={isPresent ? undefined : 'overflow-hidden'}
      aria-hidden={!isPresent || undefined}
      initial={{ opacity: 0, y: -8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, height: 0 }}
    >
      {/* The space between sets is part of each, so that it closes with it. */}
      <div className="pb-1">{children}</div>
    </m.li>
  )
}
