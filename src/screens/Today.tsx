import { Pencil, Play, Plus } from 'lucide-react'
import { useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { ScreenTitle } from '../components/ScreenTitle.tsx'
import { Button } from '../components/ui/button.tsx'
import { useFinishWorkout } from '../components/useFinishWorkout.ts'
import { useLocalDay } from '../components/useLocalDay.ts'
import { WorkoutSummary } from '../components/WorkoutSummary.tsx'
import * as repo from '../db/repo.ts'
import { useRead } from '../db/useRead.ts'
import { dayLabel, localDay } from '../lib/format.ts'
import type { Workout } from '../types.ts'

async function loadToday() {
  const [active, [last], exercises, saved] = await Promise.all([
    repo.getActiveWorkout(),
    repo.listFinishedWorkouts(),
    repo.listExercises(),
    repo.listRoutines(),
  ])
  const names = new Map(exercises.map((exercise) => [exercise.id, exercise.name]))
  const routines = saved.map(({ id, name, exerciseIds }) => ({
    id,
    name,
    exercises: exerciseIds.flatMap((exerciseId) => names.get(exerciseId) ?? []),
  }))
  if (!last) return { active, routines, last: null }

  const sets = (await repo.getWorkoutSets(last.id)).filter((set) => set.done)
  return { active, routines, last: { date: last.startedAt, sets, names } }
}

export function Today() {
  const data = useRead(loadToday)
  const navigate = useNavigate()
  const finishWorkout = useFinishWorkout()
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
                  onClick={() => void finishAndStart(active)}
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

          <Routines routines={data.routines} isWorkoutActive={active !== undefined} />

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

interface RoutinesProps {
  /** With the names of their exercises. */
  routines: { id: number; name: string; exercises: string[] }[]
  isWorkoutActive: boolean
}

function Routines({ routines, isWorkoutActive }: RoutinesProps) {
  const navigate = useNavigate()
  /** What failed: starting the routine with this id, or adding the examples. */
  const [failed, setFailed] = useState<number | 'examples' | null>(null)
  // Set at once, unlike state, so a double tap can't open the workout twice.
  const starting = useRef(false)
  const title = useRef<HTMLHeadingElement>(null)

  async function start(routineId: number) {
    if (starting.current) return
    starting.current = true
    setFailed(null)
    try {
      const id = await repo.startWorkout(routineId)
      navigate(`/workout/${id}`)
    } catch {
      setFailed(routineId)
    }
    starting.current = false
  }

  async function addExamples() {
    setFailed(null)
    try {
      await repo.addExampleRoutines()
      // The button that was pressed goes.
      title.current?.focus({ preventScroll: true })
    } catch {
      setFailed('examples')
    }
  }

  return (
    <section className="card flex flex-col gap-3 p-4" aria-labelledby="routines">
      <div className="flex flex-col gap-1">
        <h2 ref={title} id="routines" tabIndex={-1} className="heading outline-none">
          Routines
        </h2>
        {routines.length === 0 ? (
          <p className="text-muted-foreground">Start a list of exercises in one tap.</p>
        ) : (
          isWorkoutActive && (
            <p id="routines-reason" className="text-muted-foreground">
              Finish your workout to start a routine.
            </p>
          )
        )}
      </div>

      {routines.length > 0 && (
        <ul className="divide-y border-y">
          {routines.map(({ id, name, exercises }) => (
            <li key={id} className="flex flex-col gap-1 py-3">
              <div className="flex items-center gap-1">
                <h3 className="min-w-0 flex-1 text-lg font-semibold wrap-anywhere">{name}</h3>
                <Button asChild variant="ghost" size="icon">
                  <Link to={`/routines/${id}`} aria-label={`Edit ${name}`}>
                    <Pencil aria-hidden />
                  </Link>
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  aria-label={`Start ${name}`}
                  aria-describedby={isWorkoutActive ? 'routines-reason' : undefined}
                  disabled={isWorkoutActive}
                  onClick={() => void start(id)}
                >
                  <Play aria-hidden fill="currentColor" />
                  Start
                </Button>
              </div>
              <p className="truncate text-sm text-muted-foreground">
                {exercises.join(', ') || 'No exercises'}
              </p>
              {failed === id && (
                <p role="alert" className="text-danger">
                  Couldn't start {name}. Please try again.
                </p>
              )}
            </li>
          ))}
        </ul>
      )}

      <div className="flex flex-wrap gap-2">
        <Button asChild variant="secondary" className="flex-auto whitespace-nowrap">
          <Link to="/routines/new">
            <Plus aria-hidden />
            New routine
          </Link>
        </Button>
        {routines.length === 0 && (
          <Button
            type="button"
            variant="secondary"
            className="flex-auto whitespace-nowrap"
            onClick={() => void addExamples()}
          >
            Add examples
          </Button>
        )}
      </div>
      {failed === 'examples' && (
        <p role="alert" className="text-danger">
          Couldn't add the examples. Please try again.
        </p>
      )}
    </section>
  )
}
