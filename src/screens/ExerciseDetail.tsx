import { memo } from 'react'
import { Link, useParams } from 'react-router'
import { BackButton } from '../components/BackButton.tsx'
import { ExerciseNote } from '../components/ExerciseNote.tsx'
import { ProgressChart } from '../components/ProgressChart.tsx'
import { ScreenTitle } from '../components/ScreenTitle.tsx'
import { Button } from '../components/ui/button.tsx'
import { nextMoment } from '../db/moment.ts'
import * as repo from '../db/repo.ts'
import { useRead } from '../db/useRead.ts'
import { dateLabels, formatSets } from '../lib/format.ts'
import { progressSeries } from '../lib/stats.ts'
import type { Session, Unit } from '../types.ts'

const RECENT_SESSIONS = 5

/** Returns null if there is no such exercise. */
async function loadExercise(id: number) {
  const readAt = nextMoment()
  // IndexedDB rejects keys such as NaN, so don't ask for them.
  const exercise = Number.isSafeInteger(id) ? await repo.getExercise(id) : undefined
  if (!exercise) return null

  return { exercise, unit: await repo.getUnit(), readAt }
}

export function ExerciseDetail() {
  const { id } = useParams()
  // Keyed so that no selected point carries over to another exercise.
  return <ExerciseScreen key={id} id={Number(id)} />
}

interface HistoryProps {
  /** Newest first. */
  sessions: Session[]
  unit: Unit
}

// Both are left as they are while the note is typed, which draws the screen for every letter.

const Progress = memo(function Progress({ sessions, unit }: HistoryProps) {
  return <ProgressChart series={progressSeries(sessions)} unit={unit} />
})

const RecentSessions = memo(function RecentSessions({ sessions, unit }: HistoryProps) {
  if (sessions.length === 0) return null
  const labels = dateLabels(sessions.map((session) => session.date))

  return (
    <section className="card" aria-labelledby="recent-sessions">
      <h2 id="recent-sessions" className="heading px-4 pt-4 pb-1">
        Recent sessions
      </h2>
      <ol className="divide-y">
        {sessions.slice(0, RECENT_SESSIONS).map((session, index) => (
          <li
            key={session.workoutId}
            className="flex items-baseline justify-between gap-4 px-4 py-3"
          >
            <span className="text-muted-foreground">{labels[index]}</span>
            <div className="text-right font-display text-xl leading-snug font-bold tabular-nums">
              {formatSets(session.sets, unit).map((line, set) => (
                <div key={set}>{line}</div>
              ))}
            </div>
          </li>
        ))}
      </ol>
    </section>
  )
})

function ExerciseScreen({ id }: { id: number }) {
  const data = useRead(() => loadExercise(id), [id])
  // Read apart from the exercise, which is read again whenever its note is typed in.
  const sessions = useRead(
    async () => (Number.isSafeInteger(id) ? repo.getSessions(id) : []),
    [id],
  )

  const back = <BackButton fallback="/exercises" />

  if (data === undefined || sessions === undefined) {
    return (
      <div className="flex flex-col gap-4">
        {back}
        <ScreenTitle>Exercise</ScreenTitle>
      </div>
    )
  }
  if (data === null) {
    return (
      <div className="flex flex-col gap-4">
        {back}
        <ScreenTitle>Exercise</ScreenTitle>
        <p>Exercise not found.</p>
        <Button asChild variant="secondary" className="self-start">
          <Link to="/exercises">Go to Exercises</Link>
        </Button>
      </div>
    )
  }

  const { exercise, unit, readAt } = data

  return (
    <div className="flex flex-col gap-4">
      {back}
      <ScreenTitle>{exercise.name}</ScreenTitle>
      <Progress sessions={sessions} unit={unit} />
      <ExerciseNote exercise={exercise} readAt={readAt} />

      <RecentSessions sessions={sessions} unit={unit} />
    </div>
  )
}
