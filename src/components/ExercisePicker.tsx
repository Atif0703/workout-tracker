import { Plus } from 'lucide-react'
import * as m from 'motion/react-m'
import { useState } from 'react'
import { filterByName, normalizeName } from '../lib/names.ts'
import type { Exercise } from '../types.ts'
import { ExerciseSearch } from './ExerciseSearch.tsx'
import { NewExerciseForm } from './NewExerciseForm.tsx'
import { Button } from './ui/button.tsx'

interface Props {
  /** Those that can be picked. */
  exercises: Exercise[]
  /** Those already in what they are picked for. */
  added: Exercise[]
  /** What they are picked for. */
  place?: 'workout' | 'routine'
  onPick: (exerciseId: number) => void
  /** Rejects if the exercise could not be created. */
  onCreate: (name: string) => Promise<void>
  onCancel: () => void
  /** Told whether the name of a new exercise is being typed. Has to stay the same. */
  onHasName?: (hasName: boolean) => void
}

export function ExercisePicker({
  exercises,
  added,
  place = 'workout',
  onPick,
  onCreate,
  onCancel,
  onHasName,
}: Props) {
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
      <NewExerciseForm
        initialName={search}
        onSave={onCreate}
        onCancel={() => setCreating(false)}
        onHasName={onHasName}
      />
    )
  }

  return (
    <m.div
      className="flex flex-col gap-3"
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
    >
      <ExerciseSearch search={search} onSearch={setSearch} onNew={() => setCreating(true)}>
        <Button type="button" variant="ghost" className="px-2" onClick={onCancel}>
          Cancel
        </Button>
      </ExerciseSearch>
      {alreadyAdded && <p className="text-muted-foreground">Already in this {place}</p>}
      {matches.length === 0 && (
        <>
          {!alreadyAdded && <p className="text-muted-foreground">No matching exercises.</p>}
          {name && !isTaken && (
            <Button
              type="button"
              variant="secondary"
              className="wrap-anywhere"
              onClick={() => setCreating(true)}
            >
              Add "{name}"
            </Button>
          )}
        </>
      )}
      {matches.length > 0 && (
        <ul className="card divide-y overflow-hidden">
          {matches.map(({ id, name }) => (
            <li key={id}>
              <button type="button" className="row-link font-medium" onClick={() => onPick(id)}>
                <span className="flex-1">{name}</span>
                <Plus aria-hidden className="size-5 shrink-0 text-muted-foreground" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </m.div>
  )
}
