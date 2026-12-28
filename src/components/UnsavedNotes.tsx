import { useLayoutEffect, useRef, useSyncExternalStore } from 'react'
import { Link, useLocation } from 'react-router'
import { getNoteVersion, onNoteChange, troubledNotes } from '../db/noteEdits.ts'
import { Button } from './ui/button.tsx'

/** Tells of notes that were left without being saved, on every screen but their own. */
export function UnsavedNotes() {
  useSyncExternalStore(onNoteChange, getNoteVersion)
  const { pathname } = useLocation()
  const path = (exerciseId: number) => `/exercises/${exerciseId}`
  const left = troubledNotes().filter(({ exerciseId }) => path(exerciseId) !== pathname)
  if (left.length === 0) return null

  // One notice for all, as several would cover a small screen. Once the first is dealt with,
  // it is about the next.
  const [{ exerciseId, name }] = left
  const others = left.length - 1
  return (
    <Notice to={path(exerciseId)}>
      {others === 0
        ? `Your note on ${name} isn't saved.`
        : `Your notes on ${name} and ${others} more ${others === 1 ? 'exercise' : 'exercises'} aren't saved.`}
    </Notice>
  )
}

function Notice({ to, children }: { to: string; children: string }) {
  const box = useRef<HTMLDivElement>(null)

  // Keeps what gets the focus from being scrolled to behind it: see index.css.
  useLayoutEffect(() => {
    const { style } = document.documentElement
    const measure = () =>
      style.setProperty(
        '--notice-padding',
        `calc(${box.current!.offsetHeight}px + 1rem + env(safe-area-inset-top))`,
      )
    measure()
    // It gets higher where the text needs more lines.
    window.addEventListener('resize', measure)
    return () => {
      window.removeEventListener('resize', measure)
      style.removeProperty('--notice-padding')
    }
  }, [children])

  return (
    // Sticky, as the screen may open scrolled down.
    <div
      ref={box}
      className="sticky top-[calc(0.5rem+env(safe-area-inset-top))] z-10 mb-4 flex items-center justify-between gap-2 rounded-xl border-2 border-danger bg-raised py-1.5 pr-2 pl-4"
    >
      <p role="alert" className="wrap-anywhere">
        {children}
      </p>
      <Button asChild variant="ghost">
        <Link to={to}>Open</Link>
      </Button>
    </div>
  )
}
