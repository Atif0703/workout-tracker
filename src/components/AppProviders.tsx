import { domMin, LazyMotion, MotionConfig } from 'motion/react'
import type { ReactNode } from 'react'
import { ConfirmProvider } from './ConfirmDialog.tsx'
import { DoubleTapProvider } from './DoubleTapProvider.tsx'

/** What the screens need around them: animations, a dialog to confirm things in, and double taps. */
export function AppProviders({ children }: { children: ReactNode }) {
  return (
    <LazyMotion features={domMin} strict>
      <MotionConfig reducedMotion="user" transition={{ duration: 0.15, ease: 'easeOut' }}>
        <DoubleTapProvider>
          <ConfirmProvider>{children}</ConfirmProvider>
        </DoubleTapProvider>
      </MotionConfig>
    </LazyMotion>
  )
}
