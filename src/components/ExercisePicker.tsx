import { useState } from 'react'
import { filterByName, normalizeName } from '../lib/names.ts'
import type { Exercise } from '../types.ts'
import { ExerciseSearch } from './ExerciseSearch.tsx'
import { NewExerciseForm } from './NewExerciseForm.tsx'

interface Props {
  /** Those that can be picked. */
  exercises: Exercise[]
  /** Those already in the workout. */
  added: Exercise[]
  onPick: (exerciseId: number) => void
  /** Rejects if the exercise could not be created. */
  onCreate: (name: string) => Promise<void>
  onCancel: () => void
}

export function ExercisePicker({ exercises, added, onPick, onCreate, onCancel }: Props) {
  const [search, setSearch] = useState('')
  const [creating, setCreating] = useState(false)
  const name = search.trim()
  const matches = filterByName(exercises, search)
  const isTaken = added.some((exercise) => normalizeName(exercise.name) === normalizeName(name))
  // Also said when a partial match leaves nothing else to show.
  const alreadyAdded =
    isTaken || (name !== '' && matches.length === 0 && filterByName(added, search).length > 0)

  if (creating) {
    return (
      <NewExerciseForm initialName={search} onSave={onCreate} onCancel={() => setCreating(false)} />
    )
  }

  return (
    <div className="picker">
      <ExerciseSearch search={search} onSearch={setSearch} onNew={() => setCreating(true)}>
        <button type="button" onClick={onCancel}>
          Cancel
        </button>
      </ExerciseSearch>
      {alreadyAdded && <p className="muted">Already in this workout</p>}
      {matches.length === 0 && (
        <>
          {!alreadyAdded && <p className="muted">No matching exercises.</p>}
          {name && !isTaken && (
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
