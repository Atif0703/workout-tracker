import { Pencil, Play, Plus } from 'lucide-react'
import { useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { ScreenTitle } from '../components/ScreenTitle.tsx'
import { Button } from '../components/ui/button.tsx'
import { useBusy } from '../components/useBusy.ts'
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
  /** Starting a workout, in either way. */
  const starting = useBusy()
  // Set at once, unlike state, so a double tap can't finish, or ask, twice.
  const finishing = useRef(false)

  async function start(button: HTMLElement) {
    setError(null)
    await starting.run(button, async (isHere) => {
      try {
        const id = await repo.startWorkout()
        if (isHere()) navigate(`/workout/${id}`)
      } catch {
        setError("Couldn't start a workout. Please try again.")
      }
    })
  }

  async function finishAndStart(old: Workout, button: HTMLElement) {
    if (finishing.current) return
    finishing.current = true
    setError(null)
    try {
      const name = `the workout from ${dayLabel(old.startedAt)}`
      if (await finishWorkout(old.id, { name })) await start(button)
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
                  disabled={starting.busy}
                  onClick={(event) => void finishAndStart(active, event.currentTarget)}
                >
                  Finish it and start a new one
                </Button>
              )}
            </>
          ) : (
            <Button
              type="button"
              size="lg"
              disabled={starting.busy}
              onClick={(event) => void start(event.currentTarget)}
            >
              <Play aria-hidden fill="currentColor" />
              Start workout
            </Button>
          )}
          {error && (
            <p role="alert" className="text-danger">
              {error}
            </p>
          )}

          <Routines
            routines={data.routines}
            isWorkoutActive={active !== undefined}
            starting={starting}
          />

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
  starting: ReturnType<typeof useBusy>
}

function Routines({ routines, isWorkoutActive, starting }: RoutinesProps) {
  const navigate = useNavigate()
  /** What went wrong with starting a routine, by its id, or with adding the examples. */
  const [problem, setProblem] = useState<{ at: number | 'examples'; message: string } | null>(null)
  const title = useRef<HTMLHeadingElement>(null)

  async function start(routineId: number, name: string, button: HTMLElement) {
    const report = (message: string) => setProblem({ at: routineId, message })
    setProblem(null)
    await starting.run(button, async (isHere) => {
      try {
        const id = await repo.startRoutine(routineId)
        // Started in another tab, and not shown here yet.
        if (id === null) report(`A workout was already in progress, so ${name} wasn't started.`)
        else if (isHere()) navigate(`/workout/${id}`)
      } catch {
        report(`Couldn't start ${name}. Please try again.`)
      }
    })
  }

  async function addExamples() {
    setProblem(null)
    try {
      await repo.addExampleRoutines()
      // The button that was pressed goes.
      title.current?.focus({ preventScroll: true })
    } catch {
      setProblem({ at: 'examples', message: "Couldn't add the examples. Please try again." })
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
                  disabled={isWorkoutActive || starting.busy}
                  onClick={(event) => void start(id, name, event.currentTarget)}
                >
                  <Play aria-hidden fill="currentColor" />
                  Start
                </Button>
              </div>
              <p className="truncate text-sm text-muted-foreground">
                {exercises.join(', ') || 'No exercises'}
              </p>
              {problem?.at === id && (
                <p role="alert" className="text-danger">
                  {problem.message}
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
      {problem?.at === 'examples' && (
        <p role="alert" className="text-danger">
          {problem.message}
        </p>
      )}
    </section>
  )
}
