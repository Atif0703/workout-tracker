import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { Link } from 'react-router'
import { ExerciseSearch } from '../components/ExerciseSearch.tsx'
import { NewExerciseForm } from '../components/NewExerciseForm.tsx'
import * as repo from '../db/repo.ts'
import { filterByName } from '../lib/names.ts'

export function Exercises() {
  const exercises = useLiveQuery(repo.listExercises)
  const [search, setSearch] = useState('')
  const [creating, setCreating] = useState(false)
  const matches = exercises && filterByName(exercises, search)

  async function create(name: string) {
    await repo.addExercise(name)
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
                <Link to={`/exercises/${id}`}>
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
