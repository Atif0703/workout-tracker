import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { ExerciseNameError } from '../db/repo.ts'
import { Button } from './ui/button.tsx'

interface Props {
  initialName: string
  /** Rejects if the exercise could not be saved. The parent closes the form on success. */
  onSave: (name: string) => Promise<void>
  onCancel: () => void
  /** Told whether there is a name that would be lost with the form. Has to stay the same. */
  onHasName?: (hasName: boolean) => void
}

export function NewExerciseForm({ initialName, onSave, onCancel, onHasName }: Props) {
  const [name, setName] = useState(initialName)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  // Set at once, unlike state, so a double tap can't submit twice.
  const submitted = useRef(false)
  const fieldId = useId()
  const errorId = useId()

  const hasName = name.trim() !== ''
  useEffect(() => {
    onHasName?.(hasName)
    return () => onHasName?.(false)
  }, [hasName, onHasName])

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (submitted.current) return
    submitted.current = true
    setSaving(true)
    setError(null)
    try {
      await onSave(name)
    } catch (failure) {
      setError(
        failure instanceof ExerciseNameError
          ? failure.message
          : "Couldn't save the exercise. Please try again.",
      )
      submitted.current = false
      setSaving(false)
    }
  }

  return (
    <form className="card flex flex-col gap-3 p-4" onSubmit={(event) => void submit(event)}>
      <label htmlFor={fieldId} className="font-semibold">Exercise name</label>
      <input
        id={fieldId}
        type="text"
        className="field"
        autoComplete="off"
        autoCapitalize="words"
        autoFocus
        aria-invalid={error !== null}
        aria-describedby={error ? errorId : undefined}
        value={name}
        onChange={(event) => {
          setName(event.target.value)
          setError(null)
        }}
      />
      {error && (
        <p id={errorId} role="alert" className="text-danger">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <Button type="submit" className="flex-1" disabled={saving}>
          Save
        </Button>
        <Button
          type="button"
          variant="secondary"
          className="flex-1"
          disabled={saving}
          onClick={onCancel}
        >
          Cancel
        </Button>
      </div>
    </form>
  )
}
