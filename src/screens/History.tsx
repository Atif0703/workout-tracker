import { useLiveQuery } from 'dexie-react-hooks'
import { useRef, useState } from 'react'
import { Link } from 'react-router'
import { WorkoutSummary } from '../components/WorkoutSummary.tsx'
import * as repo from '../db/repo.ts'
import { dateLabels } from '../lib/format.ts'

async function loadHistory() {
  const [history, exercises] = await Promise.all([repo.listHistory(), repo.listExercises()])
  const names = new Map(exercises.map((exercise) => [exercise.id, exercise.name]))
  return { history, names }
}

export function History() {
  const data = useLiveQuery(loadHistory)
  const [failed, setFailed] = useState(false)
  const heading = useRef<HTMLHeadingElement>(null)
  const links = useRef(new Map<number, HTMLAnchorElement>())

  const labels = data && dateLabels(data.history.map(({ workout }) => workout.startedAt))

  /** `neighbour` is the row to focus afterwards, if any remains. */
  async function remove(id: number, label: string, neighbour: number | undefined) {
    if (!window.confirm(`Delete the workout of ${label}? This can't be undone.`)) return
    try {
      await repo.deleteWorkout(id)
    } catch {
      setFailed(true)
      return
    }
    setFailed(false)
    // The row, and the focus on its button, is about to go.
    const next = neighbour === undefined ? undefined : links.current.get(neighbour)
    ;(next ?? heading.current)?.focus()
  }

  return (
    <div className="history">
      <h1 ref={heading} tabIndex={-1}>
        History
      </h1>
      {failed && (
        <p role="alert" className="field-error">
          Couldn't delete that workout. Please try again.
        </p>
      )}
      {data?.history.length === 0 && <p className="muted">No finished workouts yet.</p>}
      {data && data.history.length > 0 && (
        <ul>
          {data.history.map(({ workout, sets }, index) => {
            const label = labels![index]
            const neighbour = data.history[index + 1] ?? data.history[index - 1]
            return (
              <li key={workout.id}>
                <Link
                  ref={(link) => {
                    if (!link) return
                    links.current.set(workout.id, link)
                    return () => void links.current.delete(workout.id)
                  }}
                  to={`/workout/${workout.id}`}
                >
                  <strong>{label}</strong>
                  <WorkoutSummary sets={sets} names={data.names} />
                </Link>
                <button
                  type="button"
                  aria-label={`Delete workout of ${label}`}
                  onClick={() => void remove(workout.id, label, neighbour?.workout.id)}
                >
                  ✕
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
