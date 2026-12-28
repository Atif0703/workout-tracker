import { useSyncExternalStore } from 'react'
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

  return (
    // Sticky, as the screen may open scrolled down.
    <div className="sticky top-[calc(0.5rem+env(safe-area-inset-top))] z-10 mb-4 flex flex-col gap-2">
      {left.map(({ exerciseId, name }) => (
        <div
          key={exerciseId}
          className="flex items-center justify-between gap-2 rounded-xl border-2 border-danger bg-raised py-1.5 pr-2 pl-4"
        >
          <p role="alert" className="wrap-anywhere">
            Your note on {name} isn't saved.
          </p>
          <Button asChild variant="ghost">
            <Link to={path(exerciseId)}>Open</Link>
          </Button>
        </div>
      ))}
    </div>
  )
}
