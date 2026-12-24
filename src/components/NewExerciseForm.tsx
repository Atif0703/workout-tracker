import { useId, useRef, useState, type FormEvent } from 'react'
import { ExerciseNameError } from '../db/repo.ts'

interface Props {
  initialName: string
  /** Rejects if the exercise could not be saved. The parent closes the form on success. */
  onSave: (name: string) => Promise<void>
  onCancel: () => void
}

export function NewExerciseForm({ initialName, onSave, onCancel }: Props) {
  const [name, setName] = useState(initialName)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  // Set at once, unlike state, so a double tap can't submit twice.
  const submitted = useRef(false)
  const fieldId = useId()
  const errorId = useId()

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
    <form className="new-exercise-form" onSubmit={(event) => void submit(event)}>
      <label htmlFor={fieldId}>Exercise name</label>
      <input
        id={fieldId}
        type="text"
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
        <p id={errorId} role="alert" className="field-error">
          {error}
        </p>
      )}
      <div className="form-actions">
        <button type="submit" className="primary" disabled={saving}>
          Save
        </button>
        <button type="button" disabled={saving} onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  )
}
