import { useLiveQuery } from 'dexie-react-hooks'
import { useLayoutEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router'
import { BackButton } from '../components/BackButton.tsx'
import { ExercisePicker } from '../components/ExercisePicker.tsx'
import { RestTimer } from '../components/RestTimer.tsx'
import { SetRow } from '../components/SetRow.tsx'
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
  // This screen's set deletions, run one at a time.
  const deletions = useRef(Promise.resolve())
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
  if (data === undefined || (data === null && leaving)) return <h1>Workout</h1>
  if (data === null) {
    return (
      <>
        <h1>Workout</h1>
        <p>Workout not found.</p>
        <Link className="button" to="/">
          Go to Today
        </Link>
      </>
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
    const worked = await attempt(['finish'], async () => {
      const current = await repo.getWorkoutSets(id)
      const warning = !current.some((set) => set.done)
        ? 'No sets are confirmed, so this workout will be discarded. Finish anyway?'
        : current.some((set) => !set.done)
          ? 'Sets you have not confirmed will be removed. Finish workout?'
          : null
      if (warning && !window.confirm(warning)) return

      setLeaving(true)
      await repo.finishWorkout(id)
      clearRest(id)
      navigate('/')
    })
    if (!worked) setLeaving(false)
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
      const warning = `This is the last set, so the workout of ${date} will be deleted too. This can't be undone. Delete it?`
      if (!window.confirm(warning)) return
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
    deletions.current = deletions.current
      .then(() => deleteSet(setId))
      // Reported, and caught so that later deletions still run.
      .catch(() => markUnsaved(deleteKeys(setId)))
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
    <div className="workout">
      {isFinished && <BackButton fallback="/history" disabled={leaving} />}
      <h1>{isFinished ? `Workout · ${date}` : 'Workout'}</h1>

      {groups.map(([exerciseId, exerciseSets]) => (
        <section key={exerciseId} className="exercise" aria-labelledby={`exercise-${exerciseId}`}>
          <h2 id={`exercise-${exerciseId}`}>
            <Link to={`/exercises/${exerciseId}`} onClick={() => saveScroll(visit, window.scrollY)}>
              {names.get(exerciseId)}
            </Link>
          </h2>
          <div className="set-row set-header" aria-hidden="true">
            <span>Set</span>
            <span>{unit}</span>
            <span>Reps</span>
          </div>
          <ol>
            {exerciseSets.map((set, index) => (
              <SetRow
                // A new unit re-reads the stored weight, so the text matches its label.
                key={`${set.id}-${unit}`}
                set={set}
                number={index + 1}
                unit={unit}
                onSave={(patch) =>
                  attempt(setKeys(set.id, Object.keys(patch)), () => repo.updateSet(set.id, patch))
                }
                onConfirm={() => {
                  if (!isFinished) beginRest()
                }}
                onDelete={() => queueDelete(set.id)}
              />
            ))}
          </ol>
          <button
            type="button"
            onClick={() =>
              void attempt([`add-set:${exerciseId}`], () => repo.addSet(id, exerciseId))
            }
          >
            Add set
          </button>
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
        <button type="button" className="primary" onClick={() => setPicking(true)}>
          Add exercise
        </button>
      )}

      {!isFinished && (
        <button type="button" onClick={() => void finish()}>
          Finish workout
        </button>
      )}

      {/* Last on the screen and sticky: it floats above the nav bar while scrolling,
          and at the end of the page sits in its own space. */}
      <div className="dock">
        {unsaved.size > 0 && (
          <div className="error">
            <p role="alert">Couldn't save your last change. Please try again.</p>
            <button type="button" aria-label="Dismiss error" onClick={() => setUnsaved(new Set())}>
              Dismiss
            </button>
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
