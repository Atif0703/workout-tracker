import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AppProviders } from '../components/AppProviders.tsx'
import { db } from '../db/db.ts'
import * as repo from '../db/repo.ts'
import { exerciseId, finishedWorkout, resetDatabase } from '../test/data.ts'
import { readDialog } from '../test/dialog.ts'
import { Workout } from './Workout.tsx'

beforeEach(resetDatabase)
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

function renderWorkout(id: number | string) {
  return render(
    <MemoryRouter initialEntries={[`/workout/${id}`]}>
      <AppProviders>
        <Routes>
          <Route path="/" element={<p>Today screen</p>} />
          <Route path="/workout/:id" element={<Workout />} />
        </Routes>
      </AppProviders>
    </MemoryRouter>,
  )
}

/** A workout holding the given exercises, each with its history or one blank set. */
async function workoutWith(...names: string[]) {
  const id = await repo.startWorkout()
  for (const name of names) await repo.addExerciseToWorkout(id, await exerciseId(name))
  return id
}

const button = (name: string) => screen.getByRole('button', { name })
const findButton = (name: string) => screen.findByRole('button', { name })
const weight = (set = 1, unit = 'kg') =>
  screen.getByRole('textbox', { name: `Set ${set} weight (${unit})` })
const reps = (set = 1) => screen.getByRole('textbox', { name: `Set ${set} reps` })
const findReps = (set = 1) => screen.findByRole('textbox', { name: `Set ${set} reps` })

const storedSets = (workoutId: number) => repo.getWorkoutSets(workoutId)
const expectStored = (workoutId: number, ...sets: object[]) =>
  waitFor(async () => {
    const stored = await storedSets(workoutId)
    expect(stored).toHaveLength(sets.length)
    expect(stored).toMatchObject(sets)
  })

describe('loading a workout', () => {
  it.each(['9999', 'abc', '0'])('says so and links to Today for the id %j', async (id) => {
    const user = userEvent.setup()
    renderWorkout(id)

    expect(await screen.findByText('Workout not found.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Go to Today' })).toHaveClass('button')
    await user.click(screen.getByRole('link', { name: 'Go to Today' }))
    expect(screen.getByText('Today screen')).toBeInTheDocument()
  })
})

describe('adding exercises', () => {
  it('pre-fills last session so one tap saves the set as done', async () => {
    await finishedWorkout([['Squat', 100, 5]])
    const id = await repo.startWorkout()
    const user = userEvent.setup()
    renderWorkout(id)

    await user.click(await findButton('Add exercise'))
    await user.click(button('Squat'))
    expect(await findReps()).toHaveValue('5')
    expect(weight()).toHaveValue('100')

    await user.click(button('Confirm set 1'))

    await expectStored(id, { weightKg: 100, reps: 5, done: true })
    expect(await findButton('Undo set 1')).toBeInTheDocument()
  })

  it('searches, and hides exercises already in the workout', async () => {
    const id = await workoutWith('Squat')
    const user = userEvent.setup()
    renderWorkout(id)

    await user.click(await findButton('Add exercise'))
    expect(screen.queryByRole('button', { name: 'Squat' })).not.toBeInTheDocument()

    await user.type(screen.getByRole('searchbox', { name: 'Search exercises' }), 'bENCH')
    expect(button('Bench Press')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Deadlift' })).not.toBeInTheDocument()

    await user.type(screen.getByRole('searchbox'), 'zzz')
    expect(screen.getByText('No matching exercises.')).toBeInTheDocument()
  })

  it('has blank inputs and no confirming until the set is valid', async () => {
    const id = await workoutWith('Squat')
    const user = userEvent.setup()
    renderWorkout(id)

    expect(await findReps()).toHaveValue('')
    expect(weight()).toHaveValue('')
    expect(weight()).toHaveAttribute('inputmode', 'decimal')
    expect(reps()).toHaveAttribute('inputmode', 'numeric')
    expect(button('Confirm set 1')).toBeDisabled()

    await user.type(reps(), '8')
    expect(button('Confirm set 1')).toBeDisabled()
    await expectStored(id, { weightKg: 0, reps: 0 })

    await user.type(weight(), '0')
    expect(button('Confirm set 1')).toBeEnabled()
    await expectStored(id, { weightKg: 0, reps: 8, done: false })
  })

  it('shows 0 for a bodyweight set copied from history', async () => {
    await finishedWorkout([['Pull-up', 0, 10]])
    const id = await workoutWith('Pull-up')
    renderWorkout(id)

    expect(await findReps()).toHaveValue('10')
    expect(weight()).toHaveValue('0')
  })
})

describe('sets', () => {
  it('numbers sets within each exercise, in labelled regions', async () => {
    const id = await workoutWith('Squat', 'Bench Press')
    await repo.addSet(id, await exerciseId('Squat'))
    renderWorkout(id)

    const squat = await screen.findByRole('region', { name: 'Squat' })
    const bench = screen.getByRole('region', { name: 'Bench Press' })

    expect(screen.getAllByRole('region')).toEqual([squat, bench])
    expect(within(squat).getByRole('button', { name: 'Delete set 2' })).toBeInTheDocument()
    expect(within(bench).getByRole('button', { name: 'Delete set 1' })).toBeInTheDocument()
    expect(within(bench).queryByRole('button', { name: 'Delete set 2' })).not.toBeInTheDocument()
  })

  it('adds a copy of the previous set and deletes a set', async () => {
    await finishedWorkout([['Squat', 100, 5]])
    const id = await workoutWith('Squat')
    const user = userEvent.setup()
    renderWorkout(id)

    await user.click(await findButton('Add set'))
    expect(await findReps(2)).toHaveValue('5')
    expect(weight(2)).toHaveValue('100')

    await user.clear(reps(2))
    await user.type(reps(2), '3')
    await user.click(button('Delete set 1'))

    await waitFor(() => expect(screen.queryByRole('textbox', { name: 'Set 2 reps' })).toBeNull())
    expect(reps(1)).toHaveValue('3')
    await expectStored(id, { reps: 3 })
  })

  it('undoes a confirmed set without starting the rest timer', async () => {
    await finishedWorkout([['Squat', 100, 5]])
    const id = await workoutWith('Squat')
    const [set] = await storedSets(id)
    await repo.updateSet(set.id, { done: true })
    const user = userEvent.setup()
    renderWorkout(id)

    await user.click(await findButton('Undo set 1'))

    expect(await findButton('Confirm set 1')).toBeEnabled()
    await expectStored(id, { weightKg: 100, reps: 5, done: false })
    expect(screen.queryByRole('timer')).not.toBeInTheDocument()
  })

  it('keeps every set when the screen is remounted', async () => {
    const id = await workoutWith('Squat')
    const user = userEvent.setup()
    const first = renderWorkout(id)

    await user.type(await screen.findByRole('textbox', { name: 'Set 1 weight (kg)' }), '62.25')
    await user.type(reps(), '8')
    await user.click(button('Confirm set 1'))
    await findButton('Undo set 1')
    await user.click(button('Add set'))
    await findReps(2)
    await user.clear(reps(2))
    await user.type(reps(2), '6')
    await expectStored(id, { reps: 8, done: true }, { reps: 6, done: false })
    first.unmount()
    renderWorkout(id)

    expect(await findReps(2)).toHaveValue('6')
    expect(weight(1)).toHaveValue('62.25')
    expect(weight(2)).toHaveValue('62.25')
    expect(reps(1)).toHaveValue('8')
    expect(button('Undo set 1')).toBeInTheDocument()
    expect(button('Confirm set 2')).toBeInTheDocument()
  })
})

describe('typing', () => {
  it.each(['62.', '62,5', '062.50'])('leaves the weight %j as typed', async (text) => {
    const id = await workoutWith('Squat')
    const user = userEvent.setup()
    renderWorkout(id)

    await user.type(await findReps(), '8')
    await user.type(weight(), text)

    const saved = Number(text.replace(',', '.'))
    await expectStored(id, { weightKg: saved, reps: 8 })
    // Another change makes the live query deliver fresh data to the screen.
    await user.click(button('Add set'))
    await findReps(2)
    expect(weight()).toHaveValue(text)
  })

  it('keeps fast typing and the cursor position', async () => {
    const id = await workoutWith('Squat')
    const user = userEvent.setup({ delay: null })
    renderWorkout(id)

    await user.type(await findReps(), '12')
    await user.type(weight(), '1025')
    await user.type(weight(), '.', { initialSelectionStart: 3, initialSelectionEnd: 3 })

    await expectStored(id, { weightKg: 102.5, reps: 12 })
    expect(weight()).toHaveValue('102.5')
    expect((weight() as HTMLInputElement).selectionStart).toBe(4)
  })

  it('never saves invalid text, and keeps it visible', async () => {
    const id = await workoutWith('Squat')
    const user = userEvent.setup()
    renderWorkout(id)

    await user.type(await findReps(), '8')
    await user.type(weight(), '1,000')

    expect(weight()).toHaveValue('1,000')
    expect(weight()).toHaveAttribute('aria-invalid', 'true')
    expect(button('Confirm set 1')).toBeDisabled()
    // The last valid text on the way there was "1,00".
    await expectStored(id, { weightKg: 1, reps: 8 })
  })

  it('keeps the saved values of a done set edited to something invalid', async () => {
    await finishedWorkout([['Squat', 100, 5]])
    const id = await workoutWith('Squat')
    const [set] = await storedSets(id)
    await repo.updateSet(set.id, { done: true })
    const user = userEvent.setup()
    renderWorkout(id)

    await user.clear(await findReps())

    expect(reps()).toHaveValue('')
    expect(reps()).toHaveAttribute('aria-invalid', 'true')
    expect(weight()).not.toHaveAttribute('aria-invalid', 'true')
    await expectStored(id, { weightKg: 100, reps: 5, done: true })
    await user.click(button('Undo set 1'))
    expect(await findButton('Confirm set 1')).toBeDisabled()
  })

  it('saves edits to a done set straight away', async () => {
    await finishedWorkout([['Squat', 100, 5]])
    const id = await workoutWith('Squat')
    const [set] = await storedSets(id)
    await repo.updateSet(set.id, { done: true })
    const user = userEvent.setup()
    renderWorkout(id)

    await user.type(await findReps(), '0')

    await expectStored(id, { weightKg: 100, reps: 50, done: true })
  })
})

describe('pounds', () => {
  it('stores 135 lb as kg and still shows 135 after remounting', async () => {
    await repo.setUnit('lb')
    const id = await workoutWith('Squat')
    const user = userEvent.setup()
    const first = renderWorkout(id)

    await user.type(await findReps(), '5')
    await user.type(weight(1, 'lb'), '135')
    expect(weight(1, 'lb')).toHaveValue('135')
    await waitFor(async () => expect((await storedSets(id))[0].weightKg).toBeCloseTo(61.235, 3))
    first.unmount()
    renderWorkout(id)

    await findReps()
    expect(weight(1, 'lb')).toHaveValue('135')
  })

  it('does not change a stored weight that is only shown rounded', async () => {
    await repo.setUnit('lb')
    await finishedWorkout([['Squat', 60, 5]])
    const id = await workoutWith('Squat')
    const user = userEvent.setup()
    renderWorkout(id)

    await user.click(await findReps())
    expect(weight(1, 'lb')).toHaveValue('132.3')
    await user.click(weight(1, 'lb'))
    await user.tab()
    await user.type(reps(), '{Backspace}8')
    await user.click(button('Confirm set 1'))

    await findButton('Undo set 1')
    const [set] = await storedSets(id)
    expect(set.weightKg).toBe(60)
    expect(set.reps).toBe(8)
  })
})

describe('rest timer', () => {
  it('starts at 90 seconds on confirm and restarts on the next one', async () => {
    await finishedWorkout([
      ['Squat', 100, 5],
      ['Squat', 100, 5],
    ])
    const id = await workoutWith('Squat')
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(1_000_000)
    const user = userEvent.setup()
    renderWorkout(id)

    await user.click(await findButton('Confirm set 1'))
    expect(await screen.findByRole('timer')).toHaveTextContent('1:30')

    vi.setSystemTime(1_000_000 + 100_000)
    // The timer can be on screen before its effect has started listening: run that first.
    await act(async () => {})
    act(() => void document.dispatchEvent(new Event('visibilitychange')))
    expect(screen.getByRole('timer')).toHaveTextContent('Rest over')

    await user.click(button('Confirm set 2'))
    await waitFor(() => expect(screen.getByRole('timer')).toHaveTextContent('1:30'))
  })
})

describe('finishing', () => {
  async function partlyDone() {
    await finishedWorkout([
      ['Squat', 100, 5],
      ['Squat', 100, 5],
    ])
    const id = await workoutWith('Squat')
    const [first] = await storedSets(id)
    await repo.updateSet(first.id, { done: true })
    return id
  }

  async function finish(id: number) {
    const user = userEvent.setup()
    renderWorkout(id)
    await user.click(await findButton('Finish workout'))
    return user
  }

  const dialog = () => screen.queryByRole('alertdialog')
  const findDialog = () => screen.findByRole('alertdialog')

  it('goes to Today without asking when every set is done', async () => {
    const id = await partlyDone()
    const [, second] = await storedSets(id)
    await repo.updateSet(second.id, { done: true })

    await finish(id)

    expect(await screen.findByText('Today screen')).toBeInTheDocument()
    expect(dialog()).not.toBeInTheDocument()
    expect((await repo.getWorkout(id))!.finishedAt).not.toBeNull()
  })

  it('warns that unconfirmed sets will be removed', async () => {
    const id = await partlyDone()

    const user = await finish(id)

    expect(await findDialog()).toHaveAccessibleName('Finish workout?')
    expect(dialog()).toHaveAccessibleDescription('Sets you have not confirmed will be removed.')
    expect(await storedSets(id)).toHaveLength(2)
    await readDialog()
    await user.click(button('Finish'))
    expect(await screen.findByText('Today screen')).toBeInTheDocument()
    expect(dialog()).not.toBeInTheDocument()
    expect(await storedSets(id)).toHaveLength(1)
  })

  it('warns that a workout with nothing confirmed will be discarded', async () => {
    const id = await workoutWith('Squat')

    const user = await finish(id)

    expect(await findDialog()).toHaveAccessibleName('Discard workout?')
    expect(dialog()).toHaveAccessibleDescription(
      'No sets are confirmed, so this workout will be discarded.',
    )
    expect(await repo.getWorkout(id)).toBeDefined()
    await readDialog()
    await user.click(button('Discard workout'))
    expect(await screen.findByText('Today screen')).toBeInTheDocument()
    expect(dialog()).not.toBeInTheDocument()
    expect(await repo.getWorkout(id)).toBeUndefined()
  })

  it('changes nothing when the warning is cancelled, and can be tried again', async () => {
    const id = await partlyDone()

    const user = await finish(id)
    await readDialog()
    await user.click(button('Cancel'))

    await waitFor(() => expect(button('Finish workout')).toHaveFocus())
    expect(screen.queryByText('Today screen')).not.toBeInTheDocument()
    expect((await repo.getWorkout(id))!.finishedAt).toBeNull()
    expect(await storedSets(id)).toHaveLength(2)
    await user.click(button('Finish workout'))
    expect(await findDialog()).toBeInTheDocument()
  })

  it('asks once on a double tap', async () => {
    const id = await partlyDone()
    renderWorkout(id)
    await findButton('Finish workout')

    fireEvent.click(button('Finish workout'))
    fireEvent.click(button('Finish workout'))
    await findDialog()
    // Read after both taps have read the sets.
    await act(() => storedSets(id))
    fireEvent.click(button('Cancel'))
    await act(() => storedSets(id))

    expect(dialog()).not.toBeInTheDocument()
  })
})

describe('a deleted set that is fading out', () => {
  const rows = () => screen.getAllByRole('listitem', { hidden: true })

  it('cannot be used or read out, and then goes', async () => {
    await finishedWorkout([
      ['Squat', 100, 5],
      ['Squat', 105, 3],
    ])
    const id = await workoutWith('Squat')
    renderWorkout(id)
    await findReps(2)
    const [deleted, kept] = rows()

    fireEvent.click(button('Delete set 1'))
    await waitFor(() => expect(deleted).toHaveAttribute('inert'))

    expect(deleted).toBeInTheDocument()
    expect(deleted).toHaveAttribute('aria-hidden', 'true')
    expect(screen.getAllByRole('listitem')).toEqual([kept])
    // The one that is left has its number, and only that one.
    expect(within(kept).getByRole('textbox', { name: 'Set 1 reps' })).toHaveValue('3')
    expect(screen.getAllByRole('button', { name: 'Delete set 1' })).toHaveLength(1)
    await waitFor(() => expect(deleted).not.toBeInTheDocument())
    expect(kept).toBeInTheDocument()
    expect(kept).not.toHaveAttribute('inert')
  })

  it('leaves the focus, cursor and text of a set being typed in alone', async () => {
    await finishedWorkout([
      ['Squat', 100, 5],
      ['Squat', 105, 3],
    ])
    const id = await workoutWith('Squat')
    const user = userEvent.setup()
    renderWorkout(id)
    const field = (await findReps(2)) as HTMLInputElement
    const [deleted] = rows()
    await user.type(field, '45')
    await user.keyboard('{ArrowLeft}')

    fireEvent.click(button('Delete set 1'))
    await waitFor(() => expect(deleted).toHaveAttribute('inert'))
    await user.keyboard('0')
    await waitFor(() => expect(deleted).not.toBeInTheDocument())

    expect(reps(1)).toBe(field)
    expect(field).toHaveFocus()
    expect(field).toHaveValue('3405')
    expect(field.selectionStart).toBe(3)
    await expectStored(id, { reps: 3405 })
  })
})

describe('a finished workout', () => {
  it('can be edited, without finishing or a rest timer', async () => {
    const id = await finishedWorkout([['Squat', 100, 5]])
    const user = userEvent.setup()
    renderWorkout(id)

    await user.click(await findButton('Undo set 1'))
    await user.click(await findButton('Confirm set 1'))
    await findButton('Undo set 1')

    expect(screen.queryByRole('button', { name: 'Finish workout' })).not.toBeInTheDocument()
    expect(screen.queryByRole('timer')).not.toBeInTheDocument()
    await user.type(reps(), '0')
    await expectStored(id, { reps: 50, done: true })
  })
})

describe('failed writes', () => {
  it('shows a message that can be dismissed, and retries the value on confirm', async () => {
    const id = await workoutWith('Squat')
    const user = userEvent.setup()
    renderWorkout(id)
    await user.type(await findReps(), '8')
    const fail = () => {
      throw new Error('disk full')
    }
    db.sets.hook('updating', fail)

    await user.type(weight(), '5')

    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't save your last change.")
    db.sets.hook('updating').unsubscribe(fail)
    await user.click(button('Dismiss error'))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()

    await user.click(button('Confirm set 1'))
    await expectStored(id, { weightKg: 5, reps: 8, done: true })
  })
})

/** A workout with one squat set of 100 kg x 5, not done unless asked. */
async function squatSet({ done = false } = {}) {
  await finishedWorkout([['Squat', 100, 5]])
  const id = await workoutWith('Squat')
  if (done) await repo.updateSet((await storedSets(id))[0].id, { done: true })
  return id
}

/** Makes the next write of a set fail, and only that one. */
function failNextSetUpdate() {
  const fail = () => {
    db.sets.hook('updating').unsubscribe(fail)
    throw new Error('disk full')
  }
  db.sets.hook('updating', fail)
}

const change = (input: HTMLElement, value: string) => fireEvent.change(input, { target: { value } })

describe('writes that are still in flight', () => {
  it('includes a failing edit in the confirm that follows it at once', async () => {
    const id = await squatSet()
    renderWorkout(id)
    await findReps()
    failNextSetUpdate()

    change(reps(), '8')
    fireEvent.click(button('Confirm set 1'))

    await expectStored(id, { weightKg: 100, reps: 8, done: true })
  })

  it('ends with the last text when it returns to the stored one at once', async () => {
    const id = await squatSet()
    renderWorkout(id)
    await findReps()

    change(reps(), '50')
    change(reps(), '5')

    // Read after both writes: a later transaction on the same table waits for them.
    expect(await storedSets(id)).toMatchObject([{ reps: 5 }])
  })

  it('keeps what was typed when the screen is left at once', async () => {
    const id = await squatSet()
    const user = userEvent.setup()
    const view = renderWorkout(id)

    await user.type(await findReps(), '0')
    view.unmount()

    expect(await storedSets(id)).toMatchObject([{ reps: 50 }])
  })

  it('keeps what was typed into a done set when finishing at once', async () => {
    const id = await squatSet({ done: true })
    const user = userEvent.setup()
    renderWorkout(id)

    await user.type(await findReps(), '0')
    await user.click(button('Finish workout'))

    expect(await screen.findByText('Today screen')).toBeInTheDocument()
    expect(await storedSets(id)).toMatchObject([{ reps: 50, done: true }])
  })
})

describe('the save error', () => {
  const noError = () => waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument())

  it('clears once a later edit saves the failed value', async () => {
    const id = await squatSet()
    renderWorkout(id)
    await findReps()
    failNextSetUpdate()
    change(reps(), '8')
    await screen.findByRole('alert')

    change(reps(), '9')

    await noError()
    await expectStored(id, { reps: 9 })
  })

  it('clears once a confirm that failed is tapped again', async () => {
    const id = await squatSet()
    renderWorkout(id)
    await findReps()
    failNextSetUpdate()
    fireEvent.click(button('Confirm set 1'))
    await screen.findByRole('alert')

    fireEvent.click(button('Confirm set 1'))

    await noError()
  })

  it('stays while the failed value is still unsaved', async () => {
    const id = await squatSet({ done: true })
    renderWorkout(id)
    await findReps()
    failNextSetUpdate()
    change(reps(), '8')
    await screen.findByRole('alert')

    change(reps(), '')
    fireEvent.click(button('Undo set 1'))

    await findButton('Confirm set 1')
    expect(screen.getByRole('alert')).toBeInTheDocument()
  })

  it('clears when the set that failed to save is deleted', async () => {
    const id = await squatSet()
    renderWorkout(id)
    await findReps()
    failNextSetUpdate()
    change(reps(), '8')
    await screen.findByRole('alert')

    fireEvent.click(button('Delete set 1'))

    await noError()
  })
})

describe('after finishing fails', () => {
  it('still reports the workout as not found if it goes away', async () => {
    const id = await squatSet({ done: true })
    renderWorkout(id)
    const fail = () => {
      throw new Error('disk full')
    }
    db.workouts.hook('updating', fail)
    fireEvent.click(await findButton('Finish workout'))
    await screen.findByRole('alert')
    db.workouts.hook('updating').unsubscribe(fail)

    await act(() => repo.deleteWorkout(id))

    expect(await screen.findByText('Workout not found.')).toBeInTheDocument()
  })
})

describe('changing the unit while the screen is open', () => {
  it('shows the weight in the new unit and reads edits in it', async () => {
    const id = await squatSet()
    renderWorkout(id)
    await findReps()

    await act(() => repo.setUnit('lb'))

    await waitFor(() => expect(weight(1, 'lb')).toHaveValue('220.5'))
    change(weight(1, 'lb'), '225')
    await waitFor(async () => expect((await storedSets(id))[0].weightKg).toBeCloseTo(102.058, 3))
  })
})

describe('creating an exercise', () => {
  async function openPicker(search = '') {
    const id = await repo.startWorkout()
    const user = userEvent.setup()
    renderWorkout(id)
    await user.click(await findButton('Add exercise'))
    if (search) await user.type(screen.getByRole('searchbox'), search)
    return { id, user }
  }

  const nameField = () => screen.getByRole('textbox', { name: 'Exercise name' })
  const custom = async () => (await repo.listExercises()).filter((exercise) => exercise.custom)

  it('adds it to the workout with one blank set and closes the picker', async () => {
    const { id, user } = await openPicker('Sled')

    await user.click(button('New exercise'))
    expect(nameField()).toHaveValue('Sled')
    expect(nameField()).toHaveFocus()
    await user.type(nameField(), ' Push')
    await user.click(button('Save'))

    const region = await screen.findByRole('region', { name: 'Sled Push' })
    expect(within(region).getByRole('textbox', { name: 'Set 1 reps' })).toHaveValue('')
    expect(screen.queryByRole('searchbox')).not.toBeInTheDocument()
    expect(screen.queryByRole('textbox', { name: 'Exercise name' })).not.toBeInTheDocument()
    const [exercise] = await custom()
    expect(await storedSets(id)).toMatchObject([{ exerciseId: exercise.id, done: false }])
  })

  it('creates it once on a double tap, without an error', async () => {
    const { id, user } = await openPicker('Sled')
    await user.click(button('New exercise'))

    await user.dblClick(button('Save'))

    await screen.findByRole('region', { name: 'Sled' })
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(await custom()).toHaveLength(1)
    expect(await storedSets(id)).toHaveLength(1)
  })

  it.each([
    ['   ', 'Enter a name'],
    ['squat', 'That exercise already exists'],
  ])('says why the name %j is refused', async (name, message) => {
    const { id, user } = await openPicker()
    await user.click(button('New exercise'))

    await user.type(nameField(), `${name}{Enter}`)

    expect(await screen.findByRole('alert')).toHaveTextContent(message)
    expect(nameField()).toHaveValue(name)
    expect(await storedSets(id)).toEqual([])
  })

  it('returns to the picker with the search intact on Cancel', async () => {
    const { user } = await openPicker('ben')
    await user.click(button('New exercise'))

    await user.click(button('Cancel'))

    expect(screen.getByRole('searchbox')).toHaveValue('ben')
    expect(button('Bench Press')).toBeInTheDocument()
  })

  it('offers to add a search that has no matches', async () => {
    const { user } = await openPicker('Sled Push')

    await user.click(button('Add "Sled Push"'))

    expect(nameField()).toHaveValue('Sled Push')
  })

  it('does not offer that while something matches', async () => {
    await openPicker('ben')

    expect(screen.queryByRole('button', { name: /^Add "/ })).not.toBeInTheDocument()
  })

  it('can be retried with the name respaced and recased', async () => {
    const { id, user } = await openPicker('Sled')
    await user.click(button('New exercise'))
    const fail = () => {
      throw new Error('disk full')
    }
    db.sets.hook('creating', fail)
    await user.click(button('Save'))
    await screen.findByRole('alert')
    db.sets.hook('creating').unsubscribe(fail)

    await user.clear(nameField())
    await user.type(nameField(), ' sLED {Enter}')

    await screen.findByRole('region', { name: 'Sled' })
    expect(await custom()).toHaveLength(1)
    expect(await storedSets(id)).toHaveLength(1)
  })

  it('can be retried when adding it to the workout fails', async () => {
    const { id, user } = await openPicker('Sled')
    await user.click(button('New exercise'))
    const fail = () => {
      throw new Error('disk full')
    }
    db.sets.hook('creating', fail)

    await user.click(button('Save'))
    expect(await screen.findByRole('alert')).toHaveTextContent(
      "Couldn't save the exercise. Please try again.",
    )
    db.sets.hook('creating').unsubscribe(fail)
    await user.click(button('Save'))

    await screen.findByRole('region', { name: 'Sled' })
    expect(await custom()).toHaveLength(1)
    expect(await storedSets(id)).toHaveLength(1)
  })
})

describe('searching for an exercise already in the workout', () => {
  async function searchWith(added: string[], search: string) {
    const id = await workoutWith(...added)
    const user = userEvent.setup()
    renderWorkout(id)
    await user.click(await findButton('Add exercise'))
    await user.type(screen.getByRole('searchbox'), search)
  }

  const addOffer = () => screen.queryByRole('button', { name: /^Add "/ })
  const already = () => screen.queryByText('Already in this workout')

  it('says so instead of offering a duplicate', async () => {
    await searchWith(['Squat', 'Front Squat'], ' sQUAT ')

    expect(already()).toBeInTheDocument()
    expect(screen.queryByText('No matching exercises.')).not.toBeInTheDocument()
    expect(addOffer()).not.toBeInTheDocument()
  })

  it('still offers a new name that only partly matches', async () => {
    await searchWith(['Bench Press', 'Incline Bench Press', 'Dumbbell Bench Press'], 'Bench')

    expect(already()).toBeInTheDocument()
    expect(addOffer()).toHaveTextContent('Add "Bench"')
  })

  it('says so beside other matches when the exact name is taken', async () => {
    await searchWith(['Squat'], 'squat')

    expect(already()).toBeInTheDocument()
    expect(button('Front Squat')).toBeInTheDocument()
  })

  it('stays quiet when other exercises match only partly', async () => {
    await searchWith(['Bench Press'], 'bench')

    expect(already()).not.toBeInTheDocument()
  })
})

describe('an exercise heading', () => {
  it('links to the exercise page', async () => {
    const id = await workoutWith('Squat')
    renderWorkout(id)

    expect(await screen.findByRole('link', { name: 'Squat' })).toHaveAttribute(
      'href',
      `/exercises/${await exerciseId('Squat')}`,
    )
  })
})
