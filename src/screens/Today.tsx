import { Play } from 'lucide-react'
import { useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { ScreenTitle } from '../components/ScreenTitle.tsx'
import { Button } from '../components/ui/button.tsx'
import { useFinishWorkout } from '../components/useFinishWorkout.ts'
import { useIgnoreDoubleTap } from '../components/useIgnoreDoubleTap.ts'
import { useLocalDay } from '../components/useLocalDay.ts'
import { WorkoutSummary } from '../components/WorkoutSummary.tsx'
import * as repo from '../db/repo.ts'
import { useRead } from '../db/useRead.ts'
import { dayLabel, localDay } from '../lib/format.ts'
import type { Workout } from '../types.ts'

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

export function Today() {
  const data = useRead(loadToday)
  const navigate = useNavigate()
  const finishWorkout = useFinishWorkout()
  const ignoreDoubleTap = useIgnoreDoubleTap()
  const today = useLocalDay()
  const [error, setError] = useState<string | null>(null)
  // Set at once, unlike state, so a double tap can't finish, or ask, twice.
  const finishing = useRef(false)

  async function start() {
    try {
      const id = await repo.startWorkout()
      navigate(`/workout/${id}`)
    } catch {
      setError("Couldn't start a workout. Please try again.")
    }
  }

  async function finishAndStart(old: Workout) {
    if (finishing.current) return
    finishing.current = true
    setError(null)
    try {
      const name = `the workout from ${dayLabel(old.startedAt)}`
      if (await finishWorkout(old.id, { name })) await start()
    } catch {
      setError("Couldn't finish that workout. Please try again.")
    }
    finishing.current = false
  }

  const active = data?.active
  // Forgotten, or only crossed midnight: the user knows which.
  const isFromEarlierDay = active !== undefined && localDay(active.startedAt) < today

  return (
    <div className="flex flex-col gap-4">
      <ScreenTitle>Today</ScreenTitle>
      {data && (
        <>
          {active ? (
            <>
              <Button asChild size="lg">
                <Link to={`/workout/${active.id}`}>
                  <Play aria-hidden fill="currentColor" />
                  {isFromEarlierDay ? (
                    <span>
                      Resume workout from{' '}
                      <span className="whitespace-nowrap">{dayLabel(active.startedAt)}</span>
                    </span>
                  ) : (
                    'Resume workout'
                  )}
                </Link>
              </Button>
              {isFromEarlierDay && (
                <Button
                  type="button"
                  variant="secondary"
                  onClick={(event) => {
                    ignoreDoubleTap(event.nativeEvent)
                    void finishAndStart(active)
                  }}
                >
                  Finish it and start a new one
                </Button>
              )}
            </>
          ) : (
            <Button type="button" size="lg" onClick={() => void start()}>
              <Play aria-hidden fill="currentColor" />
              Start workout
            </Button>
          )}
          {error && (
            <p role="alert" className="text-danger">
              {error}
            </p>
          )}

          <section className="card flex flex-col gap-1 p-4" aria-labelledby="last-workout">
            <h2 id="last-workout" className="text-sm font-semibold text-muted-foreground">
              Last workout
            </h2>
            {data.last ? (
              <>
                <p className="heading">{dayLabel(data.last.date)}</p>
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
