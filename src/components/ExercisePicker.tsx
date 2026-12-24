import { useState } from 'react'
import type { Exercise } from '../types.ts'
import { NewExerciseForm } from './NewExerciseForm.tsx'

interface Props {
  exercises: Exercise[]
  onPick: (exerciseId: number) => void
  /** Rejects if the exercise could not be created. */
  onCreate: (name: string) => Promise<void>
  onCancel: () => void
}

export function ExercisePicker({ exercises, onPick, onCreate, onCancel }: Props) {
  const [search, setSearch] = useState('')
  const [creating, setCreating] = useState(false)
  const name = search.trim()
  const query = name.toLowerCase()
  const matches = exercises.filter((exercise) => exercise.name.toLowerCase().includes(query))

  if (creating) {
    return (
      <NewExerciseForm initialName={search} onSave={onCreate} onCancel={() => setCreating(false)} />
    )
  }

  return (
    <div className="picker">
      <div className="picker-search">
        <input
          type="search"
          aria-label="Search exercises"
          placeholder="Search exercises"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
        <button
          type="button"
          className="primary new-exercise"
          aria-label="New exercise"
          onClick={() => setCreating(true)}
        >
          +
        </button>
        <button type="button" onClick={onCancel}>
          Cancel
        </button>
      </div>
      {matches.length === 0 && (
        <>
          <p className="muted">No matching exercises.</p>
          {name && (
            <button type="button" onClick={() => setCreating(true)}>
              Add "{name}"
            </button>
          )}
        </>
      )}
      <ul>
        {matches.map(({ id, name }) => (
          <li key={id}>
            <button type="button" onClick={() => onPick(id)}>
              {name}
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}
