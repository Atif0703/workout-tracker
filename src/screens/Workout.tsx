import { ChevronRight, Plus } from 'lucide-react'
import { AnimatePresence } from 'motion/react'
import { Fragment, useLayoutEffect, useRef, useState, type MouseEvent } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router'
import { BackButton } from '../components/BackButton.tsx'
import { ExercisePicker } from '../components/ExercisePicker.tsx'
import { NotePreview } from '../components/NotePreview.tsx'
import { RestTimer } from '../components/RestTimer.tsx'
import { ScreenTitle } from '../components/ScreenTitle.tsx'
import { SetItem } from '../components/SetItem.tsx'
import { SetRow } from '../components/SetRow.tsx'
import { Button } from '../components/ui/button.tsx'
import { useConfirm, type ConfirmOptions } from '../components/useConfirm.ts'
import { useFinishWorkout } from '../components/useFinishWorkout.ts'
import { useGoBack } from '../components/useGoBack.ts'
import { useIsHere } from '../components/useIsHere.ts'
import { useLocalDay } from '../components/useLocalDay.ts'
import { useRefusalGuard, type Refusal } from '../components/useRefusalGuard.ts'
import type { WriteSet } from '../components/useSetFields.ts'
import { nextMoment } from '../db/moment.ts'
import * as repo from '../db/repo.ts'
import { useRead } from '../db/useRead.ts'
import { dateLabels, dayLabel, formatSets, localDay } from '../lib/format.ts'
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
  const readAt = nextMoment()
  // IndexedDB rejects keys such as NaN, so don't ask for them.
  const workout = Number.isSafeInteger(id) ? await repo.getWorkout(id) : undefined
  if (!workout) return null

  const [sets, exercises, unit] = await Promise.all([
    repo.getWorkoutSets(id),
    repo.listExercises(),
    repo.getUnit(),
  ])
  return { workout, sets, exercises, unit, readAt }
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

/** What to ask before a deletion, and what it would delete. */
interface DeleteQuestion extends ConfirmOptions {
  about: 'set' | 'workout'
}

/** Runs tasks one at a time, whether or not the ones before them worked. */
function createQueue() {
  let last: Promise<unknown> = Promise.resolve()
  return {
    add<T>(task: () => Promise<T>): Promise<T> {
      const result = last.then(task)
      last = result.catch(() => {})
      return result
    },
    /** Resolves once the tasks added so far have run. */
    idle: () => last,
  }
}

function WorkoutScreen({ id }: { id: number }) {
  const data = useRead(() => loadWorkout(id), [id])
  // Read apart from the workout, which is read again for every digit that is typed.
  const exerciseIds = data ? [...new Set(data.sets.map((set) => set.exerciseId))] : null
  const lastSessions = useRead(
    async () => exerciseIds && repo.getLastSessions(id, exerciseIds),
    [id, exerciseIds?.toSorted().join()],
  )
  const navigate = useNavigate()
  const [picking, setPicking] = useState(false)
  // Set while this screen is deleting its own workout.
  const [leaving, setLeaving] = useState(false)
  const goBack = useGoBack('/history')
  const isHere = useIsHere()
  const confirm = useConfirm()
  const finishWorkout = useFinishWorkout()
  const today = useLocalDay()
  // Set at once, unlike state, so a double tap can't finish, or ask, twice.
  const finishing = useRef(false)
  // This screen's set deletions, run one at a time.
  const [deletions] = useState(createQueue)
  // Those that ask first, one at a time too, so that each asks about the sets as they are.
  // Apart, so that an open question holds up no other deletion.
  const [questions] = useState(createQueue)
  // The sets waiting in either, so that a double tap doesn't ask again.
  const deleting = useRef(new Set<number>())
  const { key: visit } = useLocation()
  const created = useRef<{ name: string; id: number } | null>(null)
  const [restStartedAt, setRestStartedAt] = useState(() => getRestStart(id))
  // What has failed to save and not been saved since.
  const [unsaved, setUnsaved] = useState<ReadonlySet<string>>(new Set())
  // How to repeat those writes that finishing must not lose.
  const failedWrites = useRef(new Map<string, () => Promise<unknown>>())
  const writesInFlight = useRef(new Set<Promise<unknown>>())
  // The newest write of each thing that finishing must not lose.
  const newestWrites = useRef(new Map<string, Promise<unknown>>())
  const [finishFailed, setFinishFailed] = useState(false)
  // The set that last refused a text. Only one can hold it: the others were left.
  const refusal = useRef<Refusal | null>(null)
  const refusalGuard = useRefusalGuard(() => refusal.current)
  // Once all is saved or dismissed, a later error has nothing to do with finishing.
  if (finishFailed && unsaved.size === 0) setFinishFailed(false)

  // Back from an exercise's page, returns to where the screen was scrolled, once the
  // sets are there to scroll to.
  const loaded = Boolean(data && lastSessions)
  useLayoutEffect(() => {
    const top = loaded ? takeScroll(visit) : undefined
    // The top needs no scrolling to.
    if (top) window.scrollTo(0, top)
  }, [loaded, visit])

  // The workout can be deleted just before we leave: don't call that "not found".
  const isLoading = data === undefined || (data !== null && !lastSessions)
  if (isLoading || (data === null && leaving)) return <ScreenTitle>Workout</ScreenTitle>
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

  const { workout, sets, exercises, unit, readAt } = data
  const isFinished = workout.finishedAt !== null
  const names = new Map(exercises.map((exercise) => [exercise.id, exercise.name]))
  const notes = new Map(exercises.map((exercise) => [exercise.id, exercise.note]))
  const groups = groupByExercise(sets)
  const added = new Set(sets.map((set) => set.exerciseId))

  const markUnsaved = (keys: string[]) =>
    setUnsaved((current) => new Set([...current, ...keys]))

  /**
   * Runs a write of the things named by `keys`, reporting a failure on screen until
   * they are written. `retries` has a way to repeat it by key, for what finishing must
   * not lose; then only those keys are reported, and only while no newer write has replaced
   * this one. Resolves to whether it worked.
   */
  async function attempt(
    keys: string[],
    write: () => Promise<unknown>,
    retries?: Record<string, () => Promise<unknown>>,
  ) {
    const writing = (async () => write())()
    writesInFlight.current.add(writing)
    for (const key of Object.keys(retries ?? {})) newestWrites.current.set(key, writing)
    const isNewest = (key: string) =>
      !retries || !(key in retries) || newestWrites.current.get(key) === writing
    try {
      await writing
      const settled = keys.filter(isNewest)
      for (const key of settled) failedWrites.current.delete(key)
      setUnsaved((current) => new Set([...current].filter((key) => !settled.includes(key))))
      return true
    } catch {
      const failed = Object.entries(retries ?? {}).filter(([key]) => isNewest(key))
      for (const [key, retry] of failed) failedWrites.current.set(key, retry)
      markUnsaved(retries ? failed.map(([key]) => key) : keys)
      return false
    } finally {
      writesInFlight.current.delete(writing)
    }
  }

  const setKeys = (setId: number, fields: string[]) => fields.map((field) => `${setId}:${field}`)

  /** Whoever changes a set after failing to delete it wants to keep it. */
  function forgetDeletion(setId: number) {
    const [deletion] = setKeys(setId, ['delete'])
    failedWrites.current.delete(deletion)
    setUnsaved((current) => new Set([...current].filter((key) => key !== deletion)))
  }

  const saveSet =
    (setId: number): WriteSet =>
    (keys, write) => {
      forgetDeletion(setId)
      return attempt(
        setKeys(setId, keys),
        () => write(keys),
        Object.fromEntries(keys.map((key) => [`${setId}:${key}`, () => write([key])])),
      )
    }

  /** Repeats the writes that failed. Resolves to whether everything is saved. */
  async function saveEverything() {
    await deletions.idle()
    while (writesInFlight.current.size > 0) await Promise.allSettled(writesInFlight.current)

    let isSaved = true
    for (const [key, retry] of [...failedWrites.current]) {
      if (!(await attempt([key], retry, { [key]: retry }))) isSaved = false
    }
    return isSaved
  }

  function dismissError() {
    setUnsaved(new Set())
    // What was typed still shows, so finishing must still save it. Anything else that
    // failed shows as not done, and may no longer be wanted.
    for (const key of failedWrites.current.keys()) {
      if (!/:(weightKg|reps)$/.test(key)) failedWrites.current.delete(key)
    }
  }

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
    setFinishFailed(false)
    const worked =
      (await saveEverything()) &&
      (await attempt(['finish'], async () => {
        const finished = await finishWorkout(id, { onFinishing: () => setLeaving(true) })
        if (finished && isHere()) navigate('/')
      }))
    if (!worked) {
      setLeaving(false)
      setFinishFailed(true)
    }
    finishing.current = false
  }

  function tapFinish(event: MouseEvent) {
    const found = refusalGuard.check(event)
    if (found === 'refused') refusal.current?.show()
    if (!found) void finish()
  }

  const date = dateLabels([workout.startedAt])[0]
  const isFromEarlierDay = localDay(workout.startedAt) < today

  // Deleting the set also settles anything of it that had failed to save.
  const deleteKeys = (setId: number) => setKeys(setId, ['delete', 'weightKg', 'reps', 'done'])

  /**
   * Deletes a set, unless that needs a question that the user has not agreed to: then it
   * returns the question. Goes by what is stored now, as the screen may be behind.
   */
  async function deleteSet(setId: number, agreed?: DeleteQuestion): Promise<DeleteQuestion | null> {
    const [stored, sets] = await Promise.all([repo.getWorkout(id), repo.getWorkoutSets(id)])
    const set = sets.find((set) => set.id === setId)
    if (!stored || !set) return null

    // A finished workout goes with its last set.
    const removesWorkout = stored.finishedAt !== null && sets.length === 1
    if (removesWorkout && agreed?.about !== 'workout') {
      return {
        about: 'workout',
        title: `Delete the workout of ${date}?`,
        description:
          "This is the last set, so the workout will be deleted too. This can't be undone.",
        confirmLabel: 'Delete workout',
        destructive: true,
      }
    }
    if (set.done && !agreed) {
      const number = sets.filter((other) => other.exerciseId === set.exerciseId).indexOf(set) + 1
      return {
        about: 'set',
        title: `Delete set ${number} of ${names.get(set.exerciseId)}?`,
        description: "You have confirmed this set. This can't be undone.",
        confirmLabel: 'Delete set',
        destructive: true,
      }
    }

    if (removesWorkout) setLeaving(true)
    const remove = () => repo.deleteSet(setId)
    const deleted = await attempt(deleteKeys(setId), remove, { [`${setId}:delete`]: remove })
    if (removesWorkout) {
      if (!deleted) setLeaving(false)
      else if (isHere()) goBack()
    }
    return null
  }

  async function askAndDelete(setId: number) {
    let question = await deletions.add(() => deleteSet(setId))
    while (question && (await confirm(question))) {
      const agreed = question
      // Asks again if the answer no longer covers what would go.
      question = await deletions.add(() => deleteSet(setId, agreed))
    }
  }

  async function requestDelete(setId: number) {
    if (deleting.current.has(setId)) return
    deleting.current.add(setId)
    try {
      const question = await deletions.add(() => deleteSet(setId))
      if (question) await questions.add(() => askAndDelete(setId))
    } catch {
      markUnsaved(setKeys(setId, ['delete']))
    } finally {
      deleting.current.delete(setId)
    }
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
      <ScreenTitle>
        {isFinished
          ? `Workout · ${date}`
          : isFromEarlierDay
            ? `Workout · ${dayLabel(workout.startedAt)}`
            : 'Workout'}
      </ScreenTitle>

      {groups.map(([exerciseId, exerciseSets]) => {
        const last = lastSessions?.get(exerciseId)
        const note = notes.get(exerciseId)
        return (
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
            {last && (
              <p className="px-1.5 text-sm text-muted-foreground tabular-nums">
                {/* With the time if it was earlier today. */}
                Last time, {dateLabels([last.date, workout.startedAt])[0]}:{' '}
                {formatSets(last.sets, unit).map((line, index) => (
                  <Fragment key={index}>
                    {index > 0 && ', '}
                    <span className="whitespace-nowrap">{line}</span>
                  </Fragment>
                ))}
              </p>
            )}
            {note && <NotePreview note={note} />}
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
                      before={last?.sets[index]}
                      readAt={readAt}
                      onWrite={saveSet(set.id)}
                      onRefuse={(refused) => {
                        refusal.current = refused
                      }}
                      onConfirm={() => {
                        if (!isFinished) beginRest()
                      }}
                      onDelete={() => void requestDelete(set.id)}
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
        )
      })}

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
        <Button
          type="button"
          variant="secondary"
          {...refusalGuard.pressProps}
          onClick={tapFinish}
        >
          Finish workout
        </Button>
      )}

      {/* Last on the screen and sticky: it floats above the nav bar while scrolling,
          and at the end of the page sits in its own space. Its background sets it apart
          from the buttons that pass behind it. */}
      <div className="sticky bottom-[calc(var(--nav-height)+1px+env(safe-area-inset-bottom))] z-10 -mx-(--gutter) flex flex-col gap-2 bg-background px-(--gutter) py-2 empty:hidden">
        {unsaved.size > 0 && (
          <div className="flex items-center justify-between gap-2 rounded-xl border-2 border-danger bg-raised py-1.5 pr-2 pl-4">
            <p role="alert">
              {finishFailed
                ? "Workout not finished: couldn't save your last change. Please try again."
                : "Couldn't save your last change. Please try again."}
            </p>
            <Button
              type="button"
              variant="ghost"
              aria-label="Dismiss error"
              onClick={dismissError}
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
