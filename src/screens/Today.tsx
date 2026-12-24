import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { Link, useNavigate } from 'react-router'
import * as repo from '../db/repo.ts'

async function loadToday() {
  const [active, [last], exercises] = await Promise.all([
    repo.getActiveWorkout(),
    repo.listFinishedWorkouts(),
    repo.listExercises(),
  ])
  if (!last) return { active, last: null }

  const sets = (await repo.getWorkoutSets(last.id)).filter((set) => set.done)
  const names = new Map(exercises.map((exercise) => [exercise.id, exercise.name]))
  return {
    active,
    last: {
      date: last.startedAt,
      exercises: [...new Set(sets.map((set) => names.get(set.exerciseId)))],
      setCount: sets.length,
    },
  }
}

const formatDate = (time: number) =>
  new Date(time).toLocaleDateString(undefined, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  })

export function Today() {
  const data = useLiveQuery(loadToday)
  const navigate = useNavigate()
  const [failed, setFailed] = useState(false)

  async function start() {
    try {
      const id = await repo.startWorkout()
      navigate(`/workout/${id}`)
    } catch {
      setFailed(true)
    }
  }

  return (
    <>
      <h1>Today</h1>
      {data && (
        <>
          {data.active ? (
            <Link className="button primary wide" to={`/workout/${data.active.id}`}>
              Resume workout
            </Link>
          ) : (
            <button type="button" className="primary wide" onClick={() => void start()}>
              Start workout
            </button>
          )}
          {failed && <p role="alert">Couldn't start a workout. Please try again.</p>}

          <section className="summary" aria-labelledby="last-workout">
            <h2 id="last-workout">Last workout</h2>
            {data.last ? (
              <>
                <p>
                  <strong>{formatDate(data.last.date)}</strong>
                </p>
                <p>{data.last.exercises.join(', ')}</p>
                <p className="muted">
                  {data.last.setCount} {data.last.setCount === 1 ? 'set' : 'sets'}
                </p>
              </>
            ) : (
              <p className="muted">No finished workouts yet.</p>
            )}
          </section>
        </>
      )}
    </>
  )
}
