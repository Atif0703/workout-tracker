import { useLiveQuery } from 'dexie-react-hooks'
import { ChevronRight, Plus } from 'lucide-react'
import { AnimatePresence } from 'motion/react'
import { useLayoutEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router'
import { BackButton } from '../components/BackButton.tsx'
import { ExercisePicker } from '../components/ExercisePicker.tsx'
import { RestTimer } from '../components/RestTimer.tsx'
import { ScreenTitle } from '../components/ScreenTitle.tsx'
import { SetItem } from '../components/SetItem.tsx'
import { SetRow } from '../components/SetRow.tsx'
import { Button } from '../components/ui/button.tsx'
import { useConfirm } from '../components/useConfirm.ts'
import { useGoBack } from '../components/useGoBack.ts'
import * as repo from '../db/repo.ts'
import { dateLabels } from '../lib/format.ts'
import { normalizeName } from '../lib/names.ts'
import { clearRest, getRestStart, startRest } from '../lib/restTimers.ts'
import { saveScroll, takeScroll } from '../lib/scrollPositions.ts'
import type { SetEntry } from '../types.ts'

const REST_SECONDS = 90

export function Workout() {
  const { id } = useParams()
  // Keyed so that nothing typed or timed carries over to another workout.
  return <WorkoutScreen key={id} id={Number(id)} />
}

/** Returns null if there is no such workout. */
async function loadWorkout(id: number) {
  // IndexedDB rejects keys such as NaN, so don't ask for them.
  const workout = Number.isSafeInteger(id) ? await repo.getWorkout(id) : undefined
  if (!workout) return null

  const [sets, exercises, unit] = await Promise.all([
    repo.getWorkoutSets(id),
    repo.listExercises(),
    repo.getUnit(),
  ])
  return { workout, sets, exercises, unit }
}

/** Sets per exercise, in the order each exercise first appears. */
function groupByExercise(sets: SetEntry[]) {
  const groups = new Map<number, SetEntry[]>()
  for (const set of sets) {
    const group = groups.get(set.exerciseId)
    if (group) group.push(set)
    else groups.set(set.exerciseId, [set])
  }
  return [...groups]
}

function WorkoutScreen({ id }: { id: number }) {
  const data = useLiveQuery(() => loadWorkout(id), [id])
  const navigate = useNavigate()
  const [picking, setPicking] = useState(false)
  // Set while this screen is deleting its own workout.
  const [leaving, setLeaving] = useState(false)
  const goBack = useGoBack('/history')
  const confirm = useConfirm()
  // Set at once, unlike state, so a double tap can't finish, or ask, twice.
  const finishing = useRef(false)
  // This screen's set deletions, run one at a time.
  const deletions = useRef<Promise<unknown>>(Promise.resolve())
  // The sets waiting in it, so that a double tap doesn't ask again.
  const deleting = useRef(new Set<number>())
  // True from confirming the last set's deletion, so that we leave only once.
  const deletingWorkout = useRef(false)
  const { key: visit } = useLocation()
  const created = useRef<{ name: string; id: number } | null>(null)
  const [restStartedAt, setRestStartedAt] = useState(() => getRestStart(id))
  // What has failed to save and not been saved since.
  const [unsaved, setUnsaved] = useState<ReadonlySet<string>>(new Set())

  // Back from an exercise's page, returns to where the screen was scrolled, once the
  // sets are there to scroll to.
  const loaded = Boolean(data)
  useLayoutEffect(() => {
    const top = loaded ? takeScroll(visit) : undefined
    // The top needs no scrolling to.
    if (top) window.scrollTo(0, top)
  }, [loaded, visit])

  // The workout can be deleted just before we leave: don't call that "not found".
  if (data === undefined || (data === null && leaving)) return <ScreenTitle>Workout</ScreenTitle>
  if (data === null) {
    return (
      <div className="flex flex-col gap-4">
        <ScreenTitle>Workout</ScreenTitle>
        <p>Workout not found.</p>
        <Button asChild variant="secondary" className="self-start">
          <Link to="/">Go to Today</Link>
        </Button>
      </div>
    )
  }

  const { workout, sets, exercises, unit } = data
  const isFinished = workout.finishedAt !== null
  const names = new Map(exercises.map((exercise) => [exercise.id, exercise.name]))
  const groups = groupByExercise(sets)
  const added = new Set(sets.map((set) => set.exerciseId))

  const markUnsaved = (keys: string[]) =>
    setUnsaved((current) => new Set([...current, ...keys]))

  /**
   * Runs a write of the things named by `keys`, reporting a failure on screen until
   * they are written. Resolves to whether it worked.
   */
  async function attempt(keys: string[], write: () => Promise<unknown>) {
    try {
      await write()
      setUnsaved((current) => new Set([...current].filter((key) => !keys.includes(key))))
      return true
    } catch {
      markUnsaved(keys)
      return false
    }
  }

  const setKeys = (setId: number, fields: string[]) => fields.map((field) => `${setId}:${field}`)

  // Kept so that a retry after a failure doesn't try to create the same exercise again.
  async function createExercise(name: string) {
    const key = normalizeName(name)
    if (created.current?.name !== key) {
      created.current = { name: key, id: await repo.addExercise(name) }
    }
    await repo.addExerciseToWorkout(id, created.current.id)
    created.current = null
    setPicking(false)
  }

  async function finish() {
    if (finishing.current) return
    finishing.current = true
    const worked = await attempt(['finish'], async () => {
      const current = await repo.getWorkoutSets(id)
      const warning = !current.some((set) => set.done)
        ? {
            title: 'Discard workout?',
            description: 'No sets are confirmed, so this workout will be discarded.',
            confirmLabel: 'Discard workout',
            destructive: true,
          }
        : current.some((set) => !set.done)
          ? {
              title: 'Finish workout?',
              description: 'Sets you have not confirmed will be removed.',
              confirmLabel: 'Finish',
            }
          : null
      if (warning && !(await confirm(warning))) return

      setLeaving(true)
      await repo.finishWorkout(id)
      clearRest(id)
      navigate('/')
    })
    if (!worked) setLeaving(false)
    finishing.current = false
  }

  const date = dateLabels([workout.startedAt])[0]

  // Deleting the set also settles anything of it that had failed to save.
  const deleteKeys = (setId: number) => setKeys(setId, ['delete', 'weightKg', 'reps', 'done'])

  async function deleteSet(setId: number) {
    if (deletingWorkout.current) return
    // A finished workout goes with its last set. Read now: the screen may be behind.
    const stored = isFinished ? await repo.getWorkoutSets(id) : []
    const removesWorkout = stored.length === 1 && stored[0].id === setId
    if (removesWorkout) {
      const confirmed = await confirm({
        title: `Delete the workout of ${date}?`,
        description:
          "This is the last set, so the workout will be deleted too. This can't be undone.",
        confirmLabel: 'Delete workout',
        destructive: true,
      })
      if (!confirmed) return
      deletingWorkout.current = true
      setLeaving(true)
    }

    const deleted = await attempt(deleteKeys(setId), () => repo.deleteSet(setId))
    if (!removesWorkout) return
    if (deleted) {
      goBack()
    } else {
      deletingWorkout.current = false
      setLeaving(false)
    }
  }

  function queueDelete(setId: number) {
    if (deleting.current.has(setId)) return
    deleting.current.add(setId)
    deletions.current = deletions.current
      .then(() => deleteSet(setId))
      // Reported, and caught so that later deletions still run.
      .catch(() => markUnsaved(deleteKeys(setId)))
      .finally(() => deleting.current.delete(setId))
  }

  function beginRest() {
    const now = Date.now()
    // Stored too, as the screen may have been left while the set was being saved.
    startRest(id, now)
    setRestStartedAt(now)
  }

  function dismissRest() {
    clearRest(id)
    setRestStartedAt(null)
  }

  return (
    <div className="flex flex-col gap-4">
      {isFinished && <BackButton fallback="/history" disabled={leaving} />}
      <ScreenTitle>{isFinished ? `Workout · ${date}` : 'Workout'}</ScreenTitle>

      {groups.map(([exerciseId, exerciseSets]) => (
        <section
          key={exerciseId}
          className="card flex flex-col gap-1 px-1.5 pt-1.5 pb-2.5 xs:px-2.5"
          aria-labelledby={`exercise-${exerciseId}`}
        >
          <h2 id={`exercise-${exerciseId}`} className="heading px-1.5">
            <Link
              className="inline-flex min-h-11 min-w-11 items-center gap-1 wrap-anywhere"
              to={`/exercises/${exerciseId}`}
              onClick={() => saveScroll(visit, window.scrollY)}
            >
              {names.get(exerciseId)}
              <ChevronRight aria-hidden className="size-5 shrink-0 text-muted-foreground" />
            </Link>
          </h2>
          <div
            className="grid grid-cols-(--set-columns) gap-1 px-1 text-center text-xs font-medium text-muted-foreground xs:gap-1.5"
            aria-hidden="true"
          >
            <span>Set</span>
            <span>{unit}</span>
            <span>Reps</span>
          </div>
          <ol>
            <AnimatePresence initial={false}>
              {exerciseSets.map((set, index) => (
                <SetItem key={set.id}>
                  <SetRow
                    // A new unit re-reads the stored weight, so the text matches its label.
                    key={unit}
                    set={set}
                    number={index + 1}
                    unit={unit}
                    onSave={(patch) =>
                      attempt(setKeys(set.id, Object.keys(patch)), () =>
                        repo.updateSet(set.id, patch),
                      )
                    }
                    onConfirm={() => {
                      if (!isFinished) beginRest()
                    }}
                    onDelete={() => queueDelete(set.id)}
                  />
                </SetItem>
              ))}
            </AnimatePresence>
          </ol>
          <Button
            type="button"
            variant="secondary"
            className="mx-1"
            onClick={() =>
              void attempt([`add-set:${exerciseId}`], () => repo.addSet(id, exerciseId))
            }
          >
            <Plus aria-hidden />
            Add set
          </Button>
        </section>
      ))}

      {picking ? (
        <ExercisePicker
          exercises={exercises.filter((exercise) => !added.has(exercise.id))}
          added={exercises.filter((exercise) => added.has(exercise.id))}
          onPick={(exerciseId) => {
            setPicking(false)
            void attempt([`add-exercise:${exerciseId}`], () =>
              repo.addExerciseToWorkout(id, exerciseId),
            )
          }}
          onCreate={createExercise}
          onCancel={() => setPicking(false)}
        />
      ) : (
        <Button type="button" className="min-h-14 text-lg" onClick={() => setPicking(true)}>
          <Plus aria-hidden strokeWidth={3} />
          Add exercise
        </Button>
      )}

      {!isFinished && (
        <Button type="button" variant="secondary" onClick={() => void finish()}>
          Finish workout
        </Button>
      )}

      {/* Last on the screen and sticky: it floats above the nav bar while scrolling,
          and at the end of the page sits in its own space. Its background sets it apart
          from the buttons that pass behind it. */}
      <div className="sticky bottom-[calc(var(--nav-height)+1px+env(safe-area-inset-bottom))] z-10 -mx-(--gutter) flex flex-col gap-2 bg-background px-(--gutter) py-2 empty:hidden">
        {unsaved.size > 0 && (
          <div className="flex items-center justify-between gap-2 rounded-xl border-2 border-danger bg-raised py-1.5 pr-2 pl-4">
            <p role="alert">Couldn't save your last change. Please try again.</p>
            <Button
              type="button"
              variant="ghost"
              aria-label="Dismiss error"
              onClick={() => setUnsaved(new Set())}
            >
              Dismiss
            </Button>
          </div>
        )}
        <RestTimer
          startedAt={isFinished ? null : restStartedAt}
          seconds={REST_SECONDS}
          onDismiss={dismissRest}
        />
      </div>
    </div>
  )
}
