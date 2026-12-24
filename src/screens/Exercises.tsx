import { useLiveQuery } from 'dexie-react-hooks'
import { ChevronRight } from 'lucide-react'
import { useCallback, useState } from 'react'
import { Link } from 'react-router'
import { ExerciseSearch } from '../components/ExerciseSearch.tsx'
import { NewExerciseForm } from '../components/NewExerciseForm.tsx'
import { ScreenTitle } from '../components/ScreenTitle.tsx'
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
    <div className="flex flex-col gap-4">
      <ScreenTitle>Exercises</ScreenTitle>
      {creating ? (
        <NewExerciseForm initialName={search} onSave={create} onCancel={() => setCreating(false)} />
      ) : (
        <>
          <ExerciseSearch search={search} onSearch={setSearch} onNew={() => setCreating(true)} />
          {matches?.length === 0 && <p className="text-muted-foreground">No matching exercises.</p>}
          {matches && matches.length > 0 && (
            <ul className="card divide-y overflow-hidden">
              {matches.map(({ id, name, custom }) => (
                <li key={id}>
                  <Link
                    ref={id === addedId ? reveal : undefined}
                    className="row-link font-medium"
                    to={`/exercises/${id}`}
                  >
                    <span className="flex-1">{name}</span>{' '}
                    {custom && (
                      <span className="text-sm font-normal text-muted-foreground">Custom</span>
                    )}
                    <ChevronRight aria-hidden className="size-5 shrink-0 text-muted-foreground" />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  )
}
