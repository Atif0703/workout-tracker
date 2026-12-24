import { useLiveQuery } from 'dexie-react-hooks'
import { useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { ExercisePicker } from '../components/ExercisePicker.tsx'
import { RestTimer } from '../components/RestTimer.tsx'
import { SetRow } from '../components/SetRow.tsx'
import * as repo from '../db/repo.ts'
import { normalizeName } from '../lib/names.ts'
import { clearRest, getRestStart, startRest } from '../lib/restTimers.ts'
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
  const [finishing, setFinishing] = useState(false)
  const created = useRef<{ name: string; id: number } | null>(null)
  const [restStartedAt, setRestStartedAt] = useState(() => getRestStart(id))
  // What has failed to save and not been saved since.
  const [unsaved, setUnsaved] = useState<ReadonlySet<string>>(new Set())

  // Finishing can delete the workout just before we leave: don't call that "not found".
  if (data === undefined || (data === null && finishing)) return <h1>Workout</h1>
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
      setUnsaved((current) => new Set([...current, ...keys]))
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

      setFinishing(true)
      await repo.finishWorkout(id)
      clearRest(id)
      navigate('/')
    })
    if (!worked) setFinishing(false)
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
      <h1>Workout</h1>

      {groups.map(([exerciseId, exerciseSets]) => (
        <section key={exerciseId} className="exercise" aria-labelledby={`exercise-${exerciseId}`}>
          <h2 id={`exercise-${exerciseId}`}>
            <Link to={`/exercises/${exerciseId}`}>{names.get(exerciseId)}</Link>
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
                onDelete={() =>
                  // Deleting the set also settles anything of it that had failed to save.
                  void attempt(setKeys(set.id, ['delete', 'weightKg', 'reps', 'done']), () =>
                    repo.deleteSet(set.id),
                  )
                }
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
