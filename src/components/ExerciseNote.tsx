import { useEffect, useId, useRef, useState } from 'react'
import * as repo from '../db/repo.ts'
import { noteDrafts } from '../lib/noteDrafts.ts'
import { MAX_NOTE } from '../lib/validate.ts'
import { Button } from './ui/button.tsx'

// How long a pause in typing is, in ms.
const PAUSE = 500

/** The note of an exercise, saved while it is typed. `note` is what is stored. */
export function ExerciseNote({ exerciseId, note }: { exerciseId: number; note: string }) {
  const [text, setText] = useState(() => noteDrafts.get(exerciseId)?.text ?? note)
  const [failed, setFailed] = useState(() => noteDrafts.get(exerciseId)?.hasFailed ?? false)
  const field = useRef<HTMLTextAreaElement>(null)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const id = useId()

  /** Stores what was typed, if that isn't stored or being stored already. */
  async function save() {
    clearTimeout(timer.current)
    const draft = noteDrafts.get(exerciseId)
    if (!draft || draft.isSaving) return
    draft.isSaving = true
    let worked = true
    try {
      await repo.setExerciseNote(exerciseId, draft.text)
    } catch {
      worked = false
    }
    draft.isSaving = false
    draft.hasFailed = !worked
    // Otherwise there is newer text, which is saved in its turn.
    if (noteDrafts.get(exerciseId) !== draft) return
    if (worked) noteDrafts.delete(exerciseId)
    setFailed(!worked)
  }

  function type(typed: string) {
    setText(typed)
    noteDrafts.set(exerciseId, { text: typed, isSaving: false, hasFailed: failed })
    clearTimeout(timer.current)
    timer.current = setTimeout(() => void save(), PAUSE)
  }

  /** Shows what is stored, as another tab may have changed it, unless that is only trimmed. */
  function showStored() {
    if (!noteDrafts.has(exerciseId) && text.trim() !== note) setText(note)
  }

  const latest = useRef({ save, showStored })
  useEffect(() => {
    latest.current = { save, showStored }
  })

  useEffect(() => {
    if (document.activeElement !== field.current) latest.current.showStored()
  }, [note])

  useEffect(() => {
    const saveNow = () => void latest.current.save()
    const saveIfHidden = () => {
      if (document.visibilityState === 'hidden') saveNow()
    }
    document.addEventListener('visibilitychange', saveIfHidden)
    window.addEventListener('pagehide', saveNow)
    return () => {
      document.removeEventListener('visibilitychange', saveIfHidden)
      window.removeEventListener('pagehide', saveNow)
      saveNow()
    }
  }, [])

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
        onChange={(event) => type(event.target.value)}
        onBlur={() => {
          void save()
          showStored()
        }}
      />
      {text.length >= MAX_NOTE && (
        <p id={`${id}most`} className="text-sm text-muted-foreground">
          The most a note can hold is {MAX_NOTE} characters.
        </p>
      )}
      {failed && (
        <div className="flex items-center justify-between gap-2">
          <p role="alert" className="text-danger">
            Couldn't save your note.
          </p>
          <Button type="button" variant="secondary" onClick={() => void save()}>
            Try again
          </Button>
        </div>
      )}
    </div>
  )
}
