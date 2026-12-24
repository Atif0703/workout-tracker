import { useLiveQuery } from 'dexie-react-hooks'
import { Link, useParams } from 'react-router'
import { BackButton } from '../components/BackButton.tsx'
import { ProgressChart } from '../components/ProgressChart.tsx'
import * as repo from '../db/repo.ts'
import { dateLabels, formatSets } from '../lib/format.ts'
import { progressSeries } from '../lib/stats.ts'

const RECENT_SESSIONS = 5

/** Returns null if there is no such exercise. */
async function loadExercise(id: number) {
  // IndexedDB rejects keys such as NaN, so don't ask for them.
  const exercise = Number.isSafeInteger(id) ? await repo.getExercise(id) : undefined
  if (!exercise) return null

  const [sessions, unit] = await Promise.all([repo.getSessions(id), repo.getUnit()])
  return { exercise, sessions, unit }
}

export function ExerciseDetail() {
  const { id } = useParams()
  // Keyed so that no selected point carries over to another exercise.
  return <ExerciseScreen key={id} id={Number(id)} />
}

function ExerciseScreen({ id }: { id: number }) {
  const data = useLiveQuery(() => loadExercise(id), [id])

  const back = <BackButton fallback="/exercises" />

  if (data === undefined) {
    return (
      <>
        {back}
        <h1>Exercise</h1>
      </>
    )
  }
  if (data === null) {
    return (
      <>
        {back}
        <h1>Exercise</h1>
        <p>Exercise not found.</p>
        <Link className="button" to="/exercises">
          Go to Exercises
        </Link>
      </>
    )
  }

  const { exercise, sessions, unit } = data
  const recent = sessions.slice(0, RECENT_SESSIONS)
  const labels = dateLabels(sessions.map((session) => session.date))

  return (
    <div className="exercise-detail">
      {back}
      <h1>{exercise.name}</h1>
      <ProgressChart series={progressSeries(sessions)} unit={unit} />

      {recent.length > 0 && (
        <section aria-labelledby="recent-sessions">
          <h2 id="recent-sessions">Recent sessions</h2>
          <ol className="sessions">
            {recent.map((session, index) => (
              <li key={session.workoutId}>
                <strong>{labels[index]}</strong>
                {formatSets(session.sets, unit).map((line, set) => (
                  <div key={set}>{line}</div>
                ))}
              </li>
            ))}
          </ol>
        </section>
      )}
    </div>
  )
}
