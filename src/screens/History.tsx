import { useLiveQuery } from 'dexie-react-hooks'
import { X } from 'lucide-react'
import { useRef, useState } from 'react'
import { Link } from 'react-router'
import { ScreenTitle } from '../components/ScreenTitle.tsx'
import { Button } from '../components/ui/button.tsx'
import { useConfirm } from '../components/useConfirm.ts'
import { WorkoutSummary } from '../components/WorkoutSummary.tsx'
import * as repo from '../db/repo.ts'
import { focusTitle } from '../lib/focus.ts'
import { dateLabels } from '../lib/format.ts'

async function loadHistory() {
  const [history, exercises] = await Promise.all([repo.listHistory(), repo.listExercises()])
  const names = new Map(exercises.map((exercise) => [exercise.id, exercise.name]))
  return { history, names }
}

export function History() {
  const data = useLiveQuery(loadHistory)
  const [failed, setFailed] = useState(false)
  const confirm = useConfirm()
  const links = useRef(new Map<number, HTMLAnchorElement>())

  const labels = data && dateLabels(data.history.map(({ workout }) => workout.startedAt))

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
      {data && data.history.length > 0 && (
        <ul className="card divide-y overflow-hidden">
          {data.history.map(({ workout, sets }, index) => {
            const label = labels![index]
            const neighbour = data.history[index + 1] ?? data.history[index - 1]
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
