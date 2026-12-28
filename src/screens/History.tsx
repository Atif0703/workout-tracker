import { X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { MonthCalendar } from '../components/MonthCalendar.tsx'
import { ScreenTitle } from '../components/ScreenTitle.tsx'
import { Button } from '../components/ui/button.tsx'
import { useConfirm } from '../components/useConfirm.ts'
import { useLocalDay } from '../components/useLocalDay.ts'
import { WorkoutSummary } from '../components/WorkoutSummary.tsx'
import * as repo from '../db/repo.ts'
import { useRead } from '../db/useRead.ts'
import { focusTitle } from '../lib/focus.ts'
import { dateLabels, dayLabel, localDay } from '../lib/format.ts'

async function loadHistory() {
  const [history, exercises] = await Promise.all([repo.listHistory(), repo.listExercises()])
  const names = new Map(exercises.map((exercise) => [exercise.id, exercise.name]))
  return { history, names }
}

export function History() {
  const data = useRead(loadHistory)
  const [failed, setFailed] = useState(false)
  const confirm = useConfirm()
  const links = useRef(new Map<number, HTMLAnchorElement>())

  const today = useLocalDay()
  // In the address, so that it is still there on coming back from a workout.
  const [params, setParams] = useSearchParams()

  const labels = data && dateLabels(data.history.map(({ workout }) => workout.startedAt))
  const rows = data?.history.map((entry, index) => ({
    ...entry,
    label: labels![index],
    day: localDay(entry.workout.startedAt),
  }))
  const counts = new Map<string, number>()
  for (const { day } of rows ?? []) counts.set(day, (counts.get(day) ?? 0) + 1)
  // A day whose last workout was deleted no longer counts as chosen.
  const chosen = params.get('day')
  const selected = chosen !== null && counts.has(chosen) ? chosen : null
  const shown = selected ? rows?.filter(({ day }) => day === selected) : rows

  const isGone = data !== undefined && chosen !== null && selected === null
  useEffect(() => {
    if (isGone) setParams({}, { replace: true })
  }, [isGone, setParams])

  const select = (day: string | null) => setParams(day ? { day } : {}, { replace: true })

  function showAll() {
    select(null)
    // The button that was pressed goes.
    focusTitle()
  }

  /** `neighbour` is the row to focus afterwards, if any remains. */
  async function remove(id: number, label: string, neighbour: number | undefined) {
    const confirmed = await confirm({
      title: `Delete the workout of ${label}?`,
      description: "This can't be undone.",
      confirmLabel: 'Delete workout',
      destructive: true,
    })
    if (!confirmed) return
    try {
      await repo.deleteWorkout(id)
    } catch {
      setFailed(true)
      return
    }
    setFailed(false)
    // The row, and the focus on its button, is about to go.
    const next = neighbour === undefined ? undefined : links.current.get(neighbour)
    if (next) next.focus()
    else focusTitle()
  }

  return (
    <div className="flex flex-col gap-4">
      <ScreenTitle>History</ScreenTitle>
      {failed && (
        <p role="alert" className="text-danger">
          Couldn't delete that workout. Please try again.
        </p>
      )}
      {data?.history.length === 0 && <p className="text-muted-foreground">No finished workouts yet.</p>}
      {counts.size > 0 && (
        <MonthCalendar counts={counts} today={today} selected={selected} onSelect={select} />
      )}
      {selected && shown && (
        <div className="flex items-center justify-between gap-2">
          <h2 className="heading">{dayLabel(shown[0].workout.startedAt)}</h2>
          <Button type="button" variant="secondary" onClick={showAll}>
            Show all
          </Button>
        </div>
      )}
      {data && shown && shown.length > 0 && (
        <ul className="card divide-y overflow-hidden">
          {shown.map(({ workout, sets, label }, index) => {
            const neighbour = shown[index + 1] ?? shown[index - 1]
            return (
              <li key={workout.id} className="flex items-center pr-1.5">
                <Link
                  ref={(link) => {
                    if (!link) return
                    links.current.set(workout.id, link)
                    return () => void links.current.delete(workout.id)
                  }}
                  className="row-link min-w-0 flex-1 flex-col items-start gap-0.5 py-3"
                  to={`/workout/${workout.id}`}
                >
                  <strong className="heading">{label}</strong>
                  <WorkoutSummary sets={sets} names={data.names} />
                </Link>
                <Button
                  type="button"
                  variant="ghost-destructive"
                  size="icon"
                  aria-label={`Delete workout of ${label}`}
                  onClick={() => void remove(workout.id, label, neighbour?.workout.id)}
                >
                  <X aria-hidden />
                </Button>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
