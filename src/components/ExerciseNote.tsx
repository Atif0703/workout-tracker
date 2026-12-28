import { useCallback, useEffect, useId, useLayoutEffect, useRef, useSyncExternalStore } from 'react'
import {
  getNoteEdit,
  isConflict,
  keepMine,
  learnNote,
  leaveNote,
  onNoteChange,
  retryNote,
  takeOther,
  typeNote,
} from '../db/noteEdits.ts'
import { focusTitle } from '../lib/focus.ts'
import { MAX_NOTE } from '../lib/validate.ts'
import type { Exercise } from '../types.ts'
import { Button } from './ui/button.tsx'

/** Where a place in a text is after the text was changed before or after it. */
function movePlace(before: string, after: string, place: number) {
  if (after.startsWith(before.slice(0, place))) return place
  const rest = before.slice(place)
  return after.endsWith(rest) ? after.length - rest.length : Math.min(place, after.length)
}

/** The note of an exercise, saved while it is typed. `readAt` is when the exercise was read. */
export function ExerciseNote({ exercise, readAt }: { exercise: Exercise; readAt: number }) {
  const { id: exerciseId, note = '' } = exercise
  const edit = useSyncExternalStore(
    onNoteChange,
    useCallback(() => getNoteEdit(exerciseId), [exerciseId]),
  )
  const field = useRef<HTMLTextAreaElement>(null)
  const id = useId()

  const text = edit?.text ?? note
  const hasConflict = edit !== undefined && isConflict(edit)
  const other = edit?.stored.note

  // Another text from another tab would put the cursor at the end.
  const cursor = useRef<{ text: string; start: number; end: number }>(null)
  useLayoutEffect(
    () =>
      // Before the field gets the new text.
      onNoteChange(() => {
        const { value, selectionStart: start, selectionEnd: end } = field.current!
        cursor.current = { text: value, start, end }
      }),
    [],
  )
  useLayoutEffect(() => {
    const before = cursor.current
    const input = field.current!
    if (!before || before.text === text || document.activeElement !== input) return
    input.setSelectionRange(
      movePlace(before.text, text, before.start),
      movePlace(before.text, text, before.end),
    )
  }, [text])

  // After the effect above, so that the first change it makes is seen.
  useLayoutEffect(() => learnNote(exercise, readAt), [exercise, readAt])

  useEffect(() => () => leaveNote(exerciseId), [exerciseId])

  /** `settle` removes the button that was pressed, and the focus with it. */
  function choose(settle: (exerciseId: number) => void) {
    focusTitle()
    settle(exerciseId)
  }

  return (
    <div className="card flex flex-col gap-2 p-4">
      <label htmlFor={id} className="heading">
        Note
      </label>
      <textarea
        ref={field}
        id={id}
        className="field field-sizing-content h-auto min-h-20 w-full resize-none py-2.5"
        rows={3}
        maxLength={MAX_NOTE}
        placeholder="Such as seat height or grip"
        aria-describedby={text.length >= MAX_NOTE ? `${id}most` : undefined}
        value={text}
        onChange={(event) => typeNote(exerciseId, event.target.value)}
        onBlur={() => retryNote(exerciseId)}
      />
      {text.length >= MAX_NOTE && (
        <p id={`${id}most`} className="text-sm text-muted-foreground">
          The most a note can hold is {MAX_NOTE} characters.
        </p>
      )}
      {hasConflict ? (
        <>
          <p role="alert" className="text-danger">
            Not saved: this note was changed in another tab.
          </p>
          {other ? (
            <div>
              <p className="text-sm text-muted-foreground">The other one:</p>
              <p className="wrap-anywhere whitespace-pre-wrap">{other}</p>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">The other one is empty.</p>
          )}
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="secondary"
              className="flex-auto"
              onClick={() => choose(keepMine)}
            >
              Keep mine
            </Button>
            <Button
              type="button"
              variant="secondary"
              className="flex-auto"
              onClick={() => choose(takeOther)}
            >
              Use the other one
            </Button>
          </div>
        </>
      ) : (
        edit?.hasFailed && (
          <div className="flex items-center justify-between gap-2">
            <p role="alert" className="text-danger">
              Couldn't save your note.
            </p>
            <Button type="button" variant="secondary" onClick={() => retryNote(exerciseId)}>
              Try again
            </Button>
          </div>
        )
      )}
    </div>
  )
}
