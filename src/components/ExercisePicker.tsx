import { useState } from 'react'
import type { Exercise } from '../types.ts'

interface Props {
  exercises: Exercise[]
  onPick: (exerciseId: number) => void
  onCancel: () => void
}

export function ExercisePicker({ exercises, onPick, onCancel }: Props) {
  const [search, setSearch] = useState('')
  const query = search.trim().toLowerCase()
  const matches = exercises.filter((exercise) => exercise.name.toLowerCase().includes(query))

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
        <button type="button" onClick={onCancel}>
          Cancel
        </button>
      </div>
      {matches.length === 0 && <p className="muted">No matching exercises.</p>}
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
