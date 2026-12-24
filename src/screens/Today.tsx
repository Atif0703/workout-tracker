import { useLiveQuery } from 'dexie-react-hooks'
import { Play } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { ScreenTitle } from '../components/ScreenTitle.tsx'
import { Button } from '../components/ui/button.tsx'
import { WorkoutSummary } from '../components/WorkoutSummary.tsx'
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
  return { active, last: { date: last.startedAt, sets, names } }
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
    <div className="flex flex-col gap-4">
      <ScreenTitle>Today</ScreenTitle>
      {data && (
        <>
          {data.active ? (
            <Button asChild size="lg">
              <Link to={`/workout/${data.active.id}`}>
                <Play aria-hidden fill="currentColor" />
                Resume workout
              </Link>
            </Button>
          ) : (
            <Button type="button" size="lg" onClick={() => void start()}>
              <Play aria-hidden fill="currentColor" />
              Start workout
            </Button>
          )}
          {failed && (
            <p role="alert" className="text-danger">
              Couldn't start a workout. Please try again.
            </p>
          )}

          <section className="card flex flex-col gap-1 p-4" aria-labelledby="last-workout">
            <h2 id="last-workout" className="text-sm font-semibold text-muted-foreground">
              Last workout
            </h2>
            {data.last ? (
              <>
                <p className="heading">{formatDate(data.last.date)}</p>
                <WorkoutSummary sets={data.last.sets} names={data.last.names} />
              </>
            ) : (
              <p className="text-muted-foreground">No finished workouts yet.</p>
            )}
          </section>
        </>
      )}
    </div>
  )
}
