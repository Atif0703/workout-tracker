import { domMin, LazyMotion, MotionConfig } from 'motion/react'
import type { ReactNode } from 'react'
import { ConfirmProvider } from './ConfirmDialog.tsx'

/** What the screens need around them: animations, and a dialog to confirm things in. */
export function AppProviders({ children }: { children: ReactNode }) {
  return (
    <LazyMotion features={domMin} strict>
      <MotionConfig reducedMotion="user" transition={{ duration: 0.15, ease: 'easeOut' }}>
        <ConfirmProvider>{children}</ConfirmProvider>
      </MotionConfig>
    </LazyMotion>
  )
}
