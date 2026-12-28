import { ArrowDown, ArrowUp, Plus, X } from 'lucide-react'
import { useId, useLayoutEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useParams } from 'react-router'
import { BackButton } from '../components/BackButton.tsx'
import { ExercisePicker } from '../components/ExercisePicker.tsx'
import { ScreenTitle } from '../components/ScreenTitle.tsx'
import { Button } from '../components/ui/button.tsx'
import { useBusy } from '../components/useBusy.ts'
import { useConfirm } from '../components/useConfirm.ts'
import { useGoBack } from '../components/useGoBack.ts'
import { useLeaveQuestion } from '../components/useLeaveQuestion.ts'
import * as repo from '../db/repo.ts'
import { useRead } from '../db/useRead.ts'
import type { Exercise } from '../types.ts'

/** What can be edited of a routine. */
interface Draft {
  name: string
  exerciseIds: number[]
}

const BLANK: Draft = { name: '', exerciseIds: [] }

const isSame = (a: Draft, b: Draft) =>
  a.name.trim() === b.name.trim() && a.exerciseIds.join() === b.exerciseIds.join()

export function RoutineEditor() {
  const { id } = useParams()
  // Keyed so that no changes carry over to another routine.
  return <RoutineScreen key={id ?? 'new'} id={id === undefined ? null : Number(id)} />
}

/** `stored` is null if there is no such routine, and blank for a new one, whose id is null. */
async function loadRoutine(id: number | null) {
  const [exercises, routine] = await Promise.all([
    repo.listExercises(),
    // IndexedDB rejects keys such as NaN, so don't ask for them.
    Number.isSafeInteger(id) ? repo.getRoutine(id!) : undefined,
  ])
  if (id === null) return { exercises, stored: BLANK }
  if (!routine) return { exercises, stored: null }

  const known = new Set(exercises.map((exercise) => exercise.id))
  const exerciseIds = [...new Set(routine.exerciseIds)].filter((id) => known.has(id))
  return { exercises, stored: { name: routine.name, exerciseIds } }
}

function RoutineScreen({ id }: { id: number | null }) {
  const data = useRead(() => loadRoutine(id), [id])
  // As first loaded: the form stays, whatever becomes of the routine meanwhile.
  const [opened, setOpened] = useState<Draft | null>(null)
  if (data?.stored && !opened) setOpened(data.stored)

  if (!data) {
    return (
      <div className="flex flex-col gap-4">
        <BackButton fallback="/" />
        <ScreenTitle>{titleOf(id)}</ScreenTitle>
      </div>
    )
  }
  if (!opened) return <NotFound />
  return <RoutineForm id={id} opened={opened} stored={data.stored} exercises={data.exercises} />
}

const titleOf = (id: number | null) => (id === null ? 'New routine' : 'Edit routine')

function NotFound() {
  return (
    <div className="flex flex-col gap-4">
      <BackButton fallback="/" />
      <ScreenTitle>Routine</ScreenTitle>
      <p>Routine not found.</p>
      <Button asChild variant="secondary" className="self-start">
        <Link to="/">Go to Today</Link>
      </Button>
    </div>
  )
}

interface FormProps {
  id: number | null
  opened: Draft
  /** As it is now, or null once it was deleted. */
  stored: Draft | null
  exercises: Exercise[]
}

function RoutineForm({ id, opened, stored, exercises }: FormProps) {
  const [draft, setDraft] = useState(opened)
  /** What the draft was made from. */
  const [base, setBase] = useState(opened)
  // What happened to the routine in another tab while there were changes here.
  const [conflict, setConflict] = useState<'changed' | 'deleted' | null>(null)
  const [picking, setPicking] = useState(false)
  const [nameError, setNameError] = useState<string | null>(null)
  const [needsExercise, setNeedsExercise] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [announcement, setAnnouncement] = useState('')
  const [isTypingExercise, setIsTypingExercise] = useState(false)
  // While this screen writes the routine itself, that is no news to it.
  const { busy: writing, run } = useBusy()
  // Set at once, unlike state, so a double tap can't ask twice.
  const asking = useRef(false)
  const nameInput = useRef<HTMLInputElement>(null)
  const saveButton = useRef<HTMLButtonElement>(null)
  const confirm = useConfirm()
  const goBack = useGoBack('/')
  const formId = useId()

  const { name, exerciseIds } = draft
  // What was deleted isn't stored, even if it is as it was.
  const hasChanges = conflict === 'deleted' || !isSame(draft, base)
  const allowLeaving = useLeaveQuestion(
    hasChanges || isTypingExercise,
    'Your changes to this routine will be lost.',
  )

  if (!writing) {
    if (!stored) {
      if ((hasChanges || isTypingExercise) && conflict !== 'deleted') setConflict('deleted')
    } else if (!isSame(stored, base)) {
      setBase(stored)
      if (hasChanges) setConflict('changed')
      else setDraft(stored)
    }
  }

  // The ids of controls to focus once the change is on screen: the first that can be.
  const focusNext = useRef<string[]>([])
  useLayoutEffect(() => {
    for (const control of focusNext.current) {
      const element = document.getElementById(control)
      if (!element || element.matches(':disabled')) continue
      element.focus({ preventScroll: true })
      break
    }
    focusNext.current = []
  })

  if (!stored && !hasChanges && !isTypingExercise && !writing) return <NotFound />

  const names = new Map(exercises.map((exercise) => [exercise.id, exercise.name]))
  const chosen = new Set(exerciseIds)
  const controlId = (action: 'up' | 'down' | 'remove', exerciseId: number) =>
    `${formId}-${action}-${exerciseId}`
  const addId = `${formId}-add`
  const nameErrorId = `${formId}-name-error`
  const needsExerciseId = `${formId}-needs-exercise`

  function move(exerciseId: number, by: -1 | 1) {
    const from = exerciseIds.indexOf(exerciseId)
    const moved = exerciseIds.filter((other) => other !== exerciseId)
    moved.splice(from + by, 0, exerciseId)
    setDraft({ name, exerciseIds: moved })
    setAnnouncement(
      `${names.get(exerciseId)} is now ${from + by + 1} of ${exerciseIds.length}.`,
    )
    // At either end, the button that got it there can't be pressed any more.
    const [same, other] = by === -1 ? (['up', 'down'] as const) : (['down', 'up'] as const)
    focusNext.current = [controlId(same, exerciseId), controlId(other, exerciseId)]
  }

  function remove(exerciseId: number) {
    const at = exerciseIds.indexOf(exerciseId)
    const left = exerciseIds.filter((other) => other !== exerciseId)
    setDraft({ name, exerciseIds: left })
    setAnnouncement(`${names.get(exerciseId)} removed.`)
    focusNext.current = [
      ...[left[at], left[at - 1]].flatMap((next) =>
        next === undefined ? [] : controlId('remove', next),
      ),
      addId,
    ]
  }

  function closePicker() {
    setPicking(false)
    focusNext.current = [addId]
  }

  function add(exerciseId: number, exerciseName: string) {
    // By now, creating the exercise may have taken a while.
    setDraft((current) => ({ ...current, exerciseIds: [...current.exerciseIds, exerciseId] }))
    setNeedsExercise(false)
    setAnnouncement(`${exerciseName} added.`)
    closePicker()
  }

  function leave() {
    allowLeaving()
    goBack()
  }

  async function save(event: FormEvent) {
    event.preventDefault()
    if (writing) return
    setError(null)
    if (exerciseIds.length === 0) {
      setNeedsExercise(true)
      if (name.trim()) {
        document.getElementById(addId)?.focus()
      } else {
        setNameError('Enter a name')
        nameInput.current!.focus()
      }
      return
    }

    await run(saveButton.current, async (isHere) => {
      try {
        await repo.saveRoutine({ id: id ?? undefined, name, exerciseIds })
        if (isHere()) leave()
      } catch (failure) {
        if (failure instanceof repo.RoutineNameError) {
          setNameError(failure.message)
          nameInput.current?.focus()
        } else {
          setError("Couldn't save the routine. Please try again.")
        }
      }
    })
  }

  async function deleteRoutine(button: HTMLElement) {
    if (asking.current) return
    asking.current = true
    setError(null)
    const confirmed = await confirm({
      title: `Delete "${base.name}"?`,
      description: "Your workouts stay as they are. This can't be undone.",
      confirmLabel: 'Delete routine',
      destructive: true,
    })
    asking.current = false
    if (!confirmed) return

    await run(button, async (isHere) => {
      try {
        await repo.deleteRoutine(id!)
        if (isHere()) leave()
      } catch {
        setError("Couldn't delete the routine. Please try again.")
      }
    })
  }

  return (
    <div className="flex flex-col gap-4">
      <BackButton fallback="/" />
      <ScreenTitle>{titleOf(id)}</ScreenTitle>
      {conflict && (
        <p role="alert">
          {conflict === 'changed'
            ? 'This routine was changed somewhere else. Saving replaces it with what is here.'
            : 'This routine was deleted somewhere else. Saving brings it back.'}
        </p>
      )}

      {/* Only the name is inside: the picker below has a form of its own. */}
      <form id={formId} className="flex flex-col gap-2" onSubmit={(event) => void save(event)}>
        <label htmlFor={`${formId}-name`} className="font-semibold">
          Routine name
        </label>
        <input
          ref={nameInput}
          id={`${formId}-name`}
          type="text"
          className="field"
          autoComplete="off"
          autoCapitalize="sentences"
          aria-invalid={nameError !== null}
          aria-describedby={nameError ? nameErrorId : undefined}
          value={name}
          onChange={(event) => {
            setDraft({ name: event.target.value, exerciseIds })
            setNameError(null)
          }}
        />
        {nameError && (
          <p id={nameErrorId} role="alert" className="text-danger">
            {nameError}
          </p>
        )}
      </form>

      <section className="flex flex-col gap-2" aria-labelledby={`${formId}-exercises`}>
        <h2 id={`${formId}-exercises`} className="font-semibold">
          Exercises
        </h2>
        {exerciseIds.length > 0 && (
          <ol className="card divide-y overflow-hidden">
            {exerciseIds.map((exerciseId, index) => {
              const exercise = names.get(exerciseId)
              // One just created, until the list has reloaded.
              if (exercise === undefined) return null
              return (
                <li key={exerciseId} className="flex items-center py-1 pr-1 pl-4">
                  <span className="min-w-0 flex-1 font-medium wrap-anywhere">{exercise}</span>
                  <Button
                    id={controlId('up', exerciseId)}
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="-outline-offset-2"
                    aria-label={`Move ${exercise} up`}
                    disabled={index === 0}
                    onClick={() => move(exerciseId, -1)}
                  >
                    <ArrowUp aria-hidden />
                  </Button>
                  <Button
                    id={controlId('down', exerciseId)}
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="-outline-offset-2"
                    aria-label={`Move ${exercise} down`}
                    disabled={index === exerciseIds.length - 1}
                    onClick={() => move(exerciseId, 1)}
                  >
                    <ArrowDown aria-hidden />
                  </Button>
                  <Button
                    id={controlId('remove', exerciseId)}
                    type="button"
                    variant="ghost-destructive"
                    size="icon"
                    className="-outline-offset-2"
                    aria-label={`Remove ${exercise}`}
                    onClick={() => remove(exerciseId)}
                  >
                    <X aria-hidden />
                  </Button>
                </li>
              )
            })}
          </ol>
        )}
        <p role="status" className="sr-only">
          {announcement}
        </p>

        {picking ? (
          <ExercisePicker
            place="routine"
            exercises={exercises.filter((exercise) => !chosen.has(exercise.id))}
            added={exercises.filter((exercise) => chosen.has(exercise.id))}
            onPick={(exerciseId) => add(exerciseId, names.get(exerciseId)!)}
            onCreate={async (name) => add(await repo.addExercise(name), name.trim())}
            onCancel={closePicker}
            onHasName={setIsTypingExercise}
          />
        ) : (
          <>
            {exerciseIds.length === 0 && (
              <p
                // Keyed, so that it is announced when it becomes an error.
                key={String(needsExercise)}
                id={needsExerciseId}
                role={needsExercise ? 'alert' : undefined}
                className={needsExercise ? 'text-danger' : 'text-muted-foreground'}
              >
                Add at least one exercise.
              </p>
            )}
            <Button
              id={addId}
              type="button"
              variant="secondary"
              aria-describedby={exerciseIds.length === 0 ? needsExerciseId : undefined}
              onClick={() => setPicking(true)}
            >
              <Plus aria-hidden />
              Add exercise
            </Button>
          </>
        )}
      </section>

      {/* Not while picking, when what is typed there would be lost. */}
      {!picking && (
        <>
          {error && (
            <p role="alert" className="text-danger">
              {error}
            </p>
          )}
          <Button
            ref={saveButton}
            type="submit"
            form={formId}
            className="min-h-14 text-lg"
            disabled={writing}
          >
            Save routine
          </Button>
          {id !== null && conflict !== 'deleted' && (
            <Button
              type="button"
              variant="ghost-destructive"
              disabled={writing}
              onClick={(event) => void deleteRoutine(event.currentTarget)}
            >
              Delete routine
            </Button>
          )}
        </>
      )}
    </div>
  )
}
