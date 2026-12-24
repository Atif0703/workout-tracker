import { useLiveQuery } from 'dexie-react-hooks'
import { useCallback, useState } from 'react'
import { Link } from 'react-router'
import { ExerciseSearch } from '../components/ExerciseSearch.tsx'
import { NewExerciseForm } from '../components/NewExerciseForm.tsx'
import * as repo from '../db/repo.ts'
import { filterByName } from '../lib/names.ts'

export function Exercises() {
  const exercises = useLiveQuery(repo.listExercises)
  const [search, setSearch] = useState('')
  const [creating, setCreating] = useState(false)
  const [addedId, setAddedId] = useState<number | null>(null)
  const matches = exercises && filterByName(exercises, search)

  // Given to the new exercise's row, which appears once the list has reloaded.
  const reveal = useCallback((row: HTMLAnchorElement | null) => {
    if (!row) return
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    row.scrollIntoView({ block: 'center', behavior: still ? 'auto' : 'smooth' })
    // Focusing would otherwise jump there at once, cutting the scroll short.
    row.focus({ preventScroll: true })
    setAddedId(null)
  }, [])

  async function create(name: string) {
    setAddedId(await repo.addExercise(name))
    if (filterByName([{ name: name.trim() }], search).length === 0) setSearch('')
    setCreating(false)
  }

  return (
    <div className="exercises">
      <h1>Exercises</h1>
      {creating ? (
        <NewExerciseForm initialName={search} onSave={create} onCancel={() => setCreating(false)} />
      ) : (
        <>
          <ExerciseSearch search={search} onSearch={setSearch} onNew={() => setCreating(true)} />
          {matches?.length === 0 && <p className="muted">No matching exercises.</p>}
          <ul>
            {matches?.map(({ id, name, custom }) => (
              <li key={id}>
                <Link ref={id === addedId ? reveal : undefined} to={`/exercises/${id}`}>
                  <span>{name}</span> {custom && <span className="tag">Custom</span>}
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  )
}
