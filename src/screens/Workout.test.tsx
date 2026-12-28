import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Link, MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AppProviders } from '../components/AppProviders.tsx'
import { db } from '../db/db.ts'
import * as repo from '../db/repo.ts'
import { clearRest, startRest } from '../lib/restTimers.ts'
import { exerciseId, finishedWorkout, resetDatabase } from '../test/data.ts'
import { readDialog } from '../test/dialog.ts'
import { pause, tapAt } from '../test/tap.ts'
import { Workout } from './Workout.tsx'

// jsdom has no layout, and so nothing to scroll.
Element.prototype.scrollIntoView ??= () => {}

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
    // It can be tapped, but only to be told so.
    expect(button('Confirm set 1')).toHaveAttribute('aria-disabled', 'true')
    // Not the 1 of "1,00", the last valid text on the way there.
    await expectStored(id, { weightKg: 0, reps: 0 })
  })

  it.each([
    ['weight', () => weight()],
    ['reps', () => reps()],
  ])('says what the most is when the %s is more, and does not save it', async (_, field) => {
    await finishedWorkout([['Squat', 100, 5]])
    const id = await workoutWith('Squat')
    const user = userEvent.setup()
    renderWorkout(id)
    await findReps()

    await user.clear(field())
    await user.type(field(), '12345')

    expect(await screen.findByRole('alert')).toHaveTextContent('The most you can enter is 9999.')
    expect(field()).toHaveAccessibleDescription('The most you can enter is 9999.')
    expect(field()).toHaveValue('12345')
    expect(button('Confirm set 1')).toHaveAttribute('aria-disabled', 'true')
    await expectStored(id, { weightKg: 100, reps: 5 })

    await user.type(field(), '{Backspace}')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(button('Confirm set 1')).toBeEnabled()
    expect(button('Confirm set 1')).not.toHaveAttribute('aria-disabled')
  })

  it('leaves numbers stored before there was a limit usable', async () => {
    await finishedWorkout([['Squat', 123456, 20000]])
    const id = await workoutWith('Squat')
    const user = userEvent.setup()
    renderWorkout(id)

    expect(await findReps()).toHaveValue('20000')
    expect(weight()).toHaveValue('123456')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    await user.clear(reps())
    await user.type(reps(), '5')
    await user.click(button('Confirm set 1'))

    await expectStored(id, { weightKg: 123456, reps: 5, done: true })
  })

  it('keeps the saved values of a done set whose reps are emptied', async () => {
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
    expect(await findButton('Confirm set 1')).toBeEnabled()
    expect(reps()).toHaveValue('5')
  })

  it('saves edits to a done set straight away', async () => {
    await finishedWorkout([['Squat', 100, 5]])
    const id = await workoutWith('Squat')
    const [set] = await storedSets(id)
    await repo.updateSet(set.id, { done: true })
    const user = userEvent.setup()
    renderWorkout(id)

    await user.type(await findReps(), '50')

    await expectStored(id, { weightKg: 100, reps: 50, done: true })
  })
})

describe('a number that turns out to be no good', () => {
  /** A set of 100 kg × 5, confirmed unless told otherwise. */
  async function squat(done = true) {
    await finishedWorkout([['Squat', 100, 5]])
    const id = await workoutWith('Squat')
    const [set] = await storedSets(id)
    await repo.updateSet(set.id, { done })
    const user = userEvent.setup()
    const view = renderWorkout(id)
    await findReps()
    return { id, setId: set.id, user, view }
  }

  const field = (name: string) => (name === 'weight' ? weight() : reps())
  const over = '12345'

  it.each([
    ['weight', over],
    ['weight', '100.555'],
    ['weight', '1,000'],
    ['reps', over],
    ['reps', '8.5'],
  ])('leaves a confirmed set as it was, and shows it on leaving %s %j', async (name, text) => {
    const { id, user, view } = await squat()

    await user.type(field(name), text)

    await expectStored(id, { weightKg: 100, reps: 5, done: true })
    expect(field(name)).toHaveValue(text)
    expect(field(name)).toHaveAttribute('aria-invalid', 'true')
    act(() => field(name).blur())
    expect(field(name)).toHaveValue(name === 'weight' ? '100' : '5')
    expect(field(name)).not.toHaveAttribute('aria-invalid', 'true')

    view.unmount()
    renderWorkout(id)
    expect(await findReps()).toHaveValue('5')
    expect(weight()).toHaveValue('100')
  })

  it.each(['weight', 'reps'])('in %s is not in the finished workout', async (name) => {
    const { id, user } = await squat()
    await user.type(field(name), over)

    await user.click(button('Finish workout'))
    expect(await screen.findByText(/^Not saved/)).toBeInTheDocument()
    await pause()
    await user.click(button('Finish workout'))

    await screen.findByText('Today screen')
    expect(await storedSets(id)).toMatchObject([{ weightKg: 100, reps: 5, done: true }])
  })

  it('is not in the workout when it is finished before anything was written', async () => {
    const { id } = await squat()
    const { updateSet, putBackSet } = repo
    const slow = () => new Promise((resolve) => setTimeout(resolve, 50))
    vi.spyOn(repo, 'updateSet').mockImplementation(async (...change) => {
      await slow()
      return updateSet(...change)
    })
    vi.spyOn(repo, 'putBackSet').mockImplementation(async (...change) => {
      await slow()
      return putBackSet(...change)
    })
    for (const text of ['1', '12', '123', '1234', over]) {
      fireEvent.change(weight(), { target: { value: text } })
    }

    fireEvent.click(button('Finish workout'))
    await pause()
    fireEvent.click(button('Finish workout'))

    await screen.findByText('Today screen')
    expect(await storedSets(id)).toMatchObject([{ weightKg: 100, reps: 5, done: true }])
  })

  it('is saved once corrected', async () => {
    const { id, user } = await squat()
    await user.type(weight(), over)
    await expectStored(id, { weightKg: 100 })

    await user.type(weight(), '{Backspace}{Backspace}')

    await expectStored(id, { weightKg: 123, reps: 5, done: true })
    act(() => weight().blur())
    expect(weight()).toHaveValue('123')
  })

  it.each([
    ['weight', 'reps', '8'],
    ['reps', 'weight', '60'],
    // As for a bodyweight exercise, and no other number than a blank set has.
    ['reps', 'weight', '0'],
  ])('in %s leaves a blank set blank, and the other field as typed', async (name, other, text) => {
    const id = await workoutWith('Squat')
    const user = userEvent.setup()
    const view = renderWorkout(id)
    await findReps()
    await user.type(field(other), text)

    await user.type(field(name), over)

    await expectStored(id, { weightKg: 0, reps: 0, done: false })
    expect(field(name)).toHaveValue(over)
    expect(field(other)).toHaveValue(text)

    await user.type(field(name), '{Backspace}{Backspace}', { skipClick: true })
    const corrected =
      name === 'weight' ? { weightKg: 123, reps: 8 } : { weightKg: Number(text), reps: 123 }
    await expectStored(id, corrected)

    view.unmount()
    renderWorkout(id)
    expect(await findReps()).toHaveValue(String(corrected.reps))
    expect(weight()).toHaveValue(String(corrected.weightKg))
  })

  it('goes back to what was confirmed, though the field was never left', async () => {
    const { id, user } = await squat(false)
    await user.type(weight(), '110')
    // On iPhones a button does not take the focus.
    fireEvent.click(button('Confirm set 1'))
    await findButton('Undo set 1')
    expect(weight()).toHaveFocus()

    await user.type(weight(), '555', { skipClick: true })

    expect(weight()).toHaveValue('110555')
    await expectStored(id, { weightKg: 110, reps: 5, done: true })
  })

  it('does not hold up a change to the other field', async () => {
    const { id, user } = await squat()
    await user.type(weight(), over)

    await user.type(reps(), '8')

    await expectStored(id, { weightKg: 100, reps: 8, done: true })
    expect(weight()).toHaveValue('100')
  })

  it.each([
    ['weight', over, 'The most you can enter is 9999.'],
    ['weight', '100.555', 'Use at most 2 decimals, such as 77.25.'],
    ['weight', '1,000', 'Use at most 2 decimals, such as 77.25.'],
    ['weight', '8x', 'Type a number, such as 77.5.'],
    ['weight', '-5', 'Type a number, such as 77.5.'],
    ['reps', over, 'The most you can enter is 9999.'],
    ['reps', '8.5', 'Type a whole number, such as 8.'],
    ['reps', '8x', 'Type a whole number, such as 8.'],
    ['reps', '0', 'Reps must be at least 1.'],
  ])('says why %s %j is refused, and after leaving that it was not saved', async (...row) => {
    const [name, text, reason] = row
    const { user } = await squat()
    await user.type(field(name), text)

    expect(screen.getByRole('alert')).toHaveTextContent(reason)
    expect(field(name)).toHaveAccessibleDescription(reason)

    // Straight into the other field, which is no edit yet.
    await user.click(field(name === 'weight' ? 'reps' : 'weight'))
    const left = `Not saved. The set still has ${name === 'weight' ? '100 kg' : '5 reps'}.`
    expect(screen.getByRole('alert')).toHaveTextContent(left)
    expect(field(name)).toHaveAccessibleDescription(left)

    await user.keyboard('7')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(field(name)).not.toHaveAccessibleDescription()
  })

  it('says nothing about a field that is only emptied, or entered and left', async () => {
    const { user } = await squat()
    await user.click(weight())
    await user.keyboard('{Backspace}')
    await user.click(reps())
    act(() => reps().blur())
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('leaves it to the save error to speak when it could not be put back', async () => {
    const { user } = await squat()
    vi.spyOn(repo, 'putBackSet').mockRejectedValue(new Error('disk full'))
    await user.type(weight(), over)
    await screen.findByText(/^Couldn't save your last change/)

    act(() => weight().blur())

    expect(weight()).toHaveValue('100')
    expect(screen.queryByText(/^Not saved/)).not.toBeInTheDocument()
  })

  it('puts back a weight that is only shown rounded exactly', async () => {
    await repo.setUnit('lb')
    const id = await workoutWith('Squat')
    const [set] = await storedSets(id)
    await repo.updateSet(set.id, { weightKg: 60, reps: 5, done: true })
    const user = userEvent.setup()
    renderWorkout(id)
    await findReps()

    await user.type(weight(1, 'lb'), over)

    await expectStored(id, { weightKg: 60 })
  })

  it('goes when a blank set is left with it, and the other number stays as typed', async () => {
    const id = await workoutWith('Squat')
    const user = userEvent.setup()
    const view = renderWorkout(id)
    await user.type(await findReps(), '8')
    await user.type(weight(), over)
    await expectStored(id, { weightKg: 0, reps: 0 })

    act(() => weight().blur())
    expect(weight()).toHaveValue('')
    expect(reps()).toHaveValue('8')
    expect(screen.getByRole('alert')).toHaveTextContent('Not saved. The set has no weight yet.')
    view.unmount()
    renderWorkout(id)
    expect(await findReps()).toHaveValue('')
    expect(weight()).toHaveValue('')
  })

  it('says so when it cannot be put back, and finishing does it', async () => {
    const { id, user } = await squat()
    vi.spyOn(repo, 'putBackSet').mockRejectedValueOnce(new Error('disk full'))

    await user.type(weight(), over)

    expect(await screen.findByText(/^Couldn't save your last change/)).toBeInTheDocument()
    await user.click(button('Finish workout'))
    await pause()
    await user.click(button('Finish workout'))
    await screen.findByText('Today screen')
    expect(await storedSets(id)).toMatchObject([{ weightKg: 100, reps: 5 }])
  })

  it('is not brought back by a write on the way that fails late', async () => {
    const { id } = await squat()
    let fail!: (error: Error) => void
    vi.spyOn(repo, 'updateSet').mockReturnValueOnce(new Promise((_, reject) => (fail = reject)))
    fireEvent.change(weight(), { target: { value: '1234' } })
    fireEvent.change(weight(), { target: { value: over } })
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)))

    await act(async () => fail(new Error('disk full')))
    fireEvent.click(button('Finish workout'))
    await pause()
    fireEvent.click(button('Finish workout'))

    await screen.findByText('Today screen')
    expect(await storedSets(id)).toMatchObject([{ weightKg: 100, reps: 5 }])
  })

  describe('while another tab changes the set', () => {
    it('leaves what that stored, even before it is seen here', async () => {
      const { id, setId, user } = await squat()
      await user.type(weight(), '1234')
      await expectStored(id, { weightKg: 1234 })

      const elsewhere = repo.updateSet(setId, { weightKg: 80 })
      fireEvent.change(weight(), { target: { value: over } })
      await elsewhere

      await act(() => new Promise((resolve) => setTimeout(resolve, 100)))
      expect(await storedSets(id)).toMatchObject([{ weightKg: 80, reps: 5 }])
    })

    it('goes back to what that stored during the edit', async () => {
      const { id, setId, user } = await squat()
      await user.click(weight())
      await act(() => repo.updateSet(setId, { weightKg: 80 }))
      await act(() => new Promise((resolve) => setTimeout(resolve, 100)))

      await user.type(weight(), over)

      await expectStored(id, { weightKg: 80, reps: 5 })
    })
  })
})

describe('tapping a button after a number that was refused', () => {
  // The clock moves only with wait(), so that a slow machine can't make two quick taps slow ones.
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date', 'performance'] })
    // It starts at 0, which React takes for an event without a time.
    vi.advanceTimersByTime(1000)
  })
  const wait = (ms: number) => act(async () => void vi.advanceTimersByTime(ms))
  const pause = () => wait(600)

  /** A set of 60 kg x 8, with `text` typed over one of its numbers. */
  async function refused(name = 'weight', text = '100.555', { done = false, count = 1 } = {}) {
    const id = await repo.startWorkout()
    const squat = await exerciseId('Squat')
    for (let set = 0; set < count; set++) {
      await repo.updateSet(await repo.addSet(id, squat), { weightKg: 60, reps: 8, done })
    }
    const user = userEvent.setup()
    renderWorkout(id)
    await findReps()
    const field = name === 'weight' ? weight() : reps()
    await user.type(field, text)
    return { id, user, field }
  }
  const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 60)))
  const message = (text = 'Not saved. The set still has 60 kg.') =>
    expect(screen.getByRole('alert')).toHaveTextContent(text)
  const today = () => screen.queryByText('Today screen')

  it.each([
    ['weight', '100.555', '60 kg'],
    ['weight', '12345', '60 kg'],
    ['reps', '8.5', '8 reps'],
  ])('%s %s: the first tap on Confirm only says so, a later one confirms', async (...row) => {
    const [name, text, kept] = row
    const { id, user, field } = await refused(name, text)

    await user.click(button('Confirm set 1'))
    await settle()

    await expectStored(id, { weightKg: 60, reps: 8, done: false })
    expect(field).not.toHaveFocus()
    message(`Not saved. The set still has ${kept}.`)
    expect(screen.queryByRole('timer')).not.toBeInTheDocument()

    await pause()
    await user.click(button('Confirm set 1'))
    await expectStored(id, { weightKg: 60, reps: 8, done: true })
    await findButton('Undo set 1')
    message(`Not saved. The set still has ${kept}.`)

    await user.type(field, '9')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('works the same with a finger', async () => {
    const { id, user } = await refused()
    const tap = () => user.pointer({ keys: '[TouchA]', target: button('Confirm set 1') })

    await tap()
    await settle()
    await expectStored(id, { weightKg: 60, done: false })
    message()

    await pause()
    await tap()
    await expectStored(id, { weightKg: 60, done: true })
  })

  it.each([120, 250])('does nothing on a second tap on Confirm after %d ms', async (gap) => {
    const { id, user } = await refused()
    await user.click(button('Confirm set 1'))
    await wait(gap)

    await user.click(button('Confirm set 1'))
    await settle()

    await expectStored(id, { weightKg: 60, reps: 8, done: false })
    message()
    await pause()
    await user.click(button('Confirm set 1'))
    await expectStored(id, { weightKg: 60, reps: 8, done: true })
  })

  it.each([120, 250])('does nothing on a second tap on Finish after %d ms', async (gap) => {
    const { id, user } = await refused('weight', '100.555', { done: true })
    await user.click(button('Finish workout'))
    await wait(gap)

    await user.click(button('Finish workout'))
    await settle()

    expect(today()).not.toBeInTheDocument()
    expect((await repo.getWorkout(id))!.finishedAt).toBeNull()
    message()
    await pause()
    await user.click(button('Finish workout'))
    expect(await screen.findByText('Today screen')).toBeInTheDocument()
    expect(await storedSets(id)).toMatchObject([{ weightKg: 60, reps: 8, done: true }])
  })

  it('does nothing on Finish right after a tap on Confirm said so', async () => {
    const { user } = await refused()
    await user.click(button('Confirm set 1'))

    await user.click(button('Finish workout'))
    await settle()

    expect(question()).not.toBeInTheDocument()
    expect(today()).not.toBeInTheDocument()
  })

  it.each(['Confirm set 1', 'Finish workout'])(
    'waits no longer for a rapid series of taps on %s',
    async (name) => {
      const { id, user } = await refused('weight', '100.555', { done: name === 'Finish workout' })
      const start = performance.now()
      const acted = async () =>
        name === 'Finish workout' ? today() !== null : (await storedSets(id))[0].done

      while (!(await acted()) && performance.now() - start < 3000) {
        await user.click(button(name))
        await wait(100)
      }

      const passed = performance.now() - start
      expect(passed).toBeGreaterThan(500)
      expect(passed).toBeLessThan(1500)
    },
  )

  it('takes a key held down on Confirm as one press', async () => {
    const { id } = await refused()
    const press = (repeat: boolean) => {
      // As browsers do: the click comes with the key, unless that was prevented.
      const confirm = screen.getByRole('button', { name: /^(Confirm|Undo) set 1$/ })
      act(() => confirm.focus())
      if (fireEvent.keyDown(confirm, { key: 'Enter', repeat })) fireEvent.click(confirm)
    }
    fireEvent.click(button('Confirm set 1'))
    message()
    const save = vi.spyOn(repo, 'updateSet')

    press(false)
    for (let count = 0; count < 8; count++) {
      await wait(100)
      press(true)
    }
    expect(save).not.toHaveBeenCalled()

    press(false)
    await wait(100)
    press(true)
    await settle()
    expect(save).toHaveBeenCalledOnce()
    await expectStored(id, { weightKg: 60, done: true })
  })

  it('is not held up by a press that was dragged off the button', async () => {
    const { id } = await refused()
    fireEvent.pointerDown(button('Confirm set 1'))
    act(() => weight().blur())
    fireEvent.pointerUp(document.body)
    await pause()

    fireEvent.click(button('Confirm set 1'))

    await expectStored(id, { weightKg: 60, done: true })
  })

  it('finishes though a number from before the limit cannot be put back at first', async () => {
    const { id, setId, user, field } = await tooMuch()
    vi.spyOn(repo, 'putBackSet').mockRejectedValueOnce(new Error('disk full'))
    await user.type(field, '12x')
    await screen.findByText(/^Couldn't save your last change/)
    await user.click(button('Finish workout'))
    expect(field).toHaveValue('12000')
    expect(field).toHaveAttribute('aria-invalid', 'false')

    // Coming back to it is no edit either.
    await user.click(field)
    await pause()
    await user.click(button('Finish workout'))

    expect(await screen.findByText('Today screen')).toBeInTheDocument()
    expect(await storedSets(id)).toMatchObject([{ id: setId, weightKg: 12000, done: true }])
  })

  /** A confirmed set of 12000 kg, from before there was a limit. */
  async function tooMuch() {
    const id = await repo.startWorkout()
    const setId = await repo.addSet(id, await exerciseId('Squat'))
    await repo.updateSet(setId, { weightKg: 12000, reps: 8, done: true })
    const user = userEvent.setup()
    renderWorkout(id)
    await findReps()
    return { id, setId, user, field: weight() }
  }

  it('leaves the field itself where a button does not take the focus', async () => {
    const { id, field } = await refused()

    fireEvent.pointerDown(button('Confirm set 1'))
    fireEvent.click(button('Confirm set 1'))
    await settle()

    expect(field).not.toHaveFocus()
    expect(field).toHaveValue('60')
    await expectStored(id, { done: false })
    message()
  })

  it.each([true, false])(
    "holds back a screen reader's click once (the focus moves with it: %s)",
    async (movesFocus) => {
      const { id } = await refused()
      const click = () => {
        if (movesFocus) act(() => button('Confirm set 1').focus())
        fireEvent.click(button('Confirm set 1'))
      }

      click()
      await settle()
      await expectStored(id, { done: false })
      message()

      click()
      await settle()
      await expectStored(id, { done: false })
      await pause()
      click()
      await expectStored(id, { weightKg: 60, done: true })
    },
  )

  it.each(['{Enter}', ' '])('confirms with the key %j, as the message was there first', async (key) => {
    const { id, user } = await refused('weight', '100.555')
    await user.tab()
    message()
    await user.tab()
    expect(button('Confirm set 1')).toHaveFocus()

    await user.keyboard(key)

    await expectStored(id, { weightKg: 60, done: true })
  })

  it('does nothing on Enter in the field', async () => {
    const { id, user, field } = await refused()

    await user.keyboard('{Enter}')
    await settle()

    expect(field).toHaveFocus()
    expect(field).toHaveValue('100.555')
    await expectStored(id, { weightKg: 60, reps: 8, done: false })
  })

  it('keeps the message until the next edit', async () => {
    const { user } = await refused()
    await user.click(button('Confirm set 1'))
    await pause()
    message()

    await user.type(reps(), '9')

    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('still confirms another set', async () => {
    const { id, user } = await refused('weight', '100.555', { count: 2 })

    await user.click(button('Confirm set 2'))

    await expectStored(id, { weightKg: 60, done: false }, { weightKg: 60, done: true })
    message()
  })

  it('undoes at once, and says that the number was not saved', async () => {
    const { id, user } = await refused('weight', '100.555', { done: true })

    await user.click(button('Undo set 1'))

    await expectStored(id, { weightKg: 60, done: false })
    message()

    // The second tap of a double tap does not confirm the old number again.
    await user.click(await findButton('Confirm set 1'))
    await settle()
    await expectStored(id, { weightKg: 60, done: false })
  })

  it('confirms at once after a field that was only emptied', async () => {
    const { id, user, field } = await refused('weight', '1')
    await user.clear(field)
    act(() => field.blur())

    await user.click(button('Confirm set 1'))

    await expectStored(id, { weightKg: 60, done: true })
  })

  it('finishes only with a later tap, and brings the set into view', async () => {
    const { id, user, field } = await refused('weight', '100.555', { done: true })
    const scrolled = vi.spyOn(Element.prototype, 'scrollIntoView')

    await user.click(button('Finish workout'))
    await settle()

    expect(today()).not.toBeInTheDocument()
    expect(question()).not.toBeInTheDocument()
    message()
    expect(scrolled.mock.contexts).toEqual([field])

    await pause()
    await user.click(button('Finish workout'))
    await screen.findByText('Today screen')
    expect(await storedSets(id)).toMatchObject([{ weightKg: 60, reps: 8, done: true }])
  })

  it.each(['{Enter}', ' '])('finishes with the key %j once the message is there', async (key) => {
    const { user } = await refused('weight', '100.555', { done: true })
    act(() => button('Finish workout').focus())
    message()

    await user.keyboard(key)

    expect(await screen.findByText('Today screen')).toBeInTheDocument()
  })

  it("holds back a screen reader's click on Finish once", async () => {
    await refused('weight', '100.555', { done: true })

    fireEvent.click(button('Finish workout'))
    await settle()
    expect(today()).not.toBeInTheDocument()
    message()

    await pause()
    fireEvent.click(button('Finish workout'))
    expect(await screen.findByText('Today screen')).toBeInTheDocument()
  })

  it('finishes with a later tap even if the number cannot be put back at first', async () => {
    const { id, user } = await refused('weight', '12', { done: true })
    vi.spyOn(repo, 'putBackSet').mockRejectedValueOnce(new Error('disk full'))
    await user.keyboard('x')
    await screen.findByText(/^Couldn't save your last change/)

    await user.click(button('Finish workout'))
    expect(today()).not.toBeInTheDocument()
    await pause()
    await user.click(button('Finish workout'))

    await screen.findByText('Today screen')
    expect(await storedSets(id)).toMatchObject([{ weightKg: 60, done: true }])
  })

  it('finishes at once if the set with that number was deleted', async () => {
    // The set that goes is animated, which takes a running clock.
    vi.useRealTimers()
    const { user } = await refused('weight', '100.555', { done: true, count: 2 })
    const [first] = screen.getAllByRole('listitem')
    fireEvent.click(button('Delete set 1'))
    await readDialog()
    fireEvent.click(button('Delete set'))
    await waitFor(() => expect(first).not.toBeInTheDocument())
    await act(() => new Promise((resolve) => setTimeout(resolve, 600)))

    await user.click(button('Finish workout'))

    expect(await screen.findByText('Today screen')).toBeInTheDocument()
  })
})

describe('emptying a field', () => {
  /** A set of 100 kg × 5. */
  async function squat({ done = true } = {}) {
    await finishedWorkout([['Squat', 100, 5]])
    const id = await workoutWith('Squat')
    const [set] = await storedSets(id)
    await repo.updateSet(set.id, { done })
    const user = userEvent.setup()
    const view = renderWorkout(id)
    await findReps()
    /** Presses keys in the field that has the focus. */
    const press = (keys: string) => user.keyboard(keys)
    return { id, setId: set.id, user, press, view }
  }
  const BACKSPACES = '{End}{Backspace}{Backspace}{Backspace}'
  const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 100)))
  const leave = () => act(() => (document.activeElement as HTMLElement).blur())

  it.each([true, false])(
    'with Backspace keeps the number of a set (confirmed: %s), shown again on leaving it',
    async (done) => {
      const { id, user, press } = await squat({ done })
      await user.click(weight())

      await press(BACKSPACES)

      expect(weight()).toHaveValue('')
      await expectStored(id, { weightKg: 100, reps: 5, done })
      leave()
      expect(weight()).toHaveValue('100')
      expect(weight()).not.toHaveAttribute('aria-invalid', 'true')
      expect(button(done ? 'Undo set 1' : 'Confirm set 1')).toBeEnabled()
      await settle()
      expect(weight()).toHaveValue('100')
    },
  )

  it('shows the number again at once, even while it is being put back', async () => {
    const { id, user, press } = await squat()
    let finish!: () => void
    const { putBackSet } = repo
    vi.spyOn(repo, 'putBackSet').mockImplementation(async (...undo) => {
      await new Promise<void>((resolve) => (finish = resolve))
      return putBackSet(...undo)
    })
    await user.click(weight())
    await press(BACKSPACES)

    leave()
    expect(weight()).toHaveValue('100')
    await settle()
    expect(weight()).toHaveValue('100')

    await act(async () => finish())
    await expectStored(id, { weightKg: 100, reps: 5 })
    expect(weight()).toHaveValue('100')
  })

  it('and typing another number saves that', async () => {
    const { id, user, press } = await squat()
    await user.click(weight())
    await press(BACKSPACES)

    await press('80')

    await expectStored(id, { weightKg: 80, reps: 5, done: true })
    leave()
    expect(weight()).toHaveValue('80')
  })

  it('is not what typing over a selected number does, which keeps what was typed', async () => {
    const { id, user, press } = await squat()
    await user.click(weight())

    await press('8')
    leave()

    await expectStored(id, { weightKg: 8, reps: 5 })
    expect(weight()).toHaveValue('8')
  })

  it('goes back to a number saved before, once the field is entered again', async () => {
    const { id, user, press } = await squat()
    await user.click(weight())
    await press('80')
    await user.click(reps())
    await user.click(weight())

    await press('{End}{Backspace}{Backspace}')

    await expectStored(id, { weightKg: 80, reps: 5 })
    leave()
    expect(weight()).toHaveValue('80')
  })

  it('and then changing the other field saves only that', async () => {
    const { id, user, press } = await squat()
    await user.click(weight())
    await press(BACKSPACES)

    await user.click(reps())
    expect(weight()).toHaveValue('100')
    await press('8')

    await expectStored(id, { weightKg: 100, reps: 8, done: true })
  })

  it('one after the other keeps both numbers', async () => {
    const { id, user, press, view } = await squat()
    await user.click(weight())
    await press(BACKSPACES)
    await user.click(reps())
    await press('{Backspace}')

    await expectStored(id, { weightKg: 100, reps: 5, done: true })
    // Left without leaving the field.
    view.unmount()
    renderWorkout(id)
    expect(await findReps()).toHaveValue('5')
    expect(weight()).toHaveValue('100')
  })

  it('leaves a blank set blank, with the other field as typed', async () => {
    const id = await workoutWith('Squat')
    const user = userEvent.setup()
    renderWorkout(id)
    await user.type(await findReps(), '8')
    await user.click(weight())
    await user.keyboard('60')
    await expectStored(id, { weightKg: 60, reps: 8 })

    await user.keyboard('{Backspace}{Backspace}')

    await expectStored(id, { weightKg: 0, reps: 0, done: false })
    leave()
    expect(weight()).toHaveValue('')
    expect(reps()).toHaveValue('8')
    expect(button('Confirm set 1')).toBeDisabled()
    await user.type(weight(), '70')
    await expectStored(id, { weightKg: 70, reps: 8 })
  })

  it('is over with finishing, which keeps the number', async () => {
    const { id, user, press } = await squat()
    await user.click(weight())
    await press(BACKSPACES)

    // At once, and without the field losing the focus.
    fireEvent.click(button('Finish workout'))

    await screen.findByText('Today screen')
    expect(await storedSets(id)).toMatchObject([{ weightKg: 100, reps: 5, done: true }])
  })

  it('is no way to confirm, or to lose the number by undoing', async () => {
    const { id, user, press } = await squat()
    await user.click(weight())
    await press(BACKSPACES)

    // As on an iPhone, where a button does not take the focus.
    fireEvent.click(button('Undo set 1'))
    await expectStored(id, { weightKg: 100, reps: 5, done: false })
    expect(await findButton('Confirm set 1')).toBeDisabled()
    expect(weight()).toHaveValue('')

    leave()
    expect(weight()).toHaveValue('100')
    expect(button('Confirm set 1')).toBeEnabled()
  })

  it('goes back to what was confirmed in the same visit to the field', async () => {
    const { id, user, press } = await squat({ done: false })
    await user.click(weight())
    await press('110')
    fireEvent.click(button('Confirm set 1'))
    await findButton('Undo set 1')

    await press(BACKSPACES)

    await expectStored(id, { weightKg: 110, reps: 5, done: true })
    leave()
    expect(weight()).toHaveValue('110')
  })

  it('is given up when the unit changes', async () => {
    const { id, user, press } = await squat()
    await user.click(weight())
    await press(BACKSPACES)

    await act(() => repo.setUnit('lb'))

    // The unit may be seen before the number that is put back.
    const inPounds = await screen.findByRole('textbox', { name: 'Set 1 weight (lb)' })
    await waitFor(() => expect(inPounds).toHaveValue('220.5'))
    await expectStored(id, { weightKg: 100, reps: 5 })
  })

  it('gives way to a number from another tab', async () => {
    const { id, setId, user, press } = await squat()
    await user.click(weight())
    await press(BACKSPACES)
    await expectStored(id, { weightKg: 100 })

    await act(() => repo.updateSet(setId, { weightKg: 90 }))
    await settle()
    expect(weight()).toHaveValue('')
    leave()

    expect(weight()).toHaveValue('90')
    await expectStored(id, { weightKg: 90, reps: 5 })
  })

  it('leaves a blank set to another tab that fills it in and confirms it', async () => {
    const id = await workoutWith('Squat')
    const [set] = await storedSets(id)
    const user = userEvent.setup()
    renderWorkout(id)
    await user.type(await findReps(), '8')
    await user.click(weight())
    await user.keyboard('6{Backspace}')
    await expectStored(id, { weightKg: 0, reps: 0 })

    await act(() => repo.updateSet(set.id, { weightKg: 90, reps: 3, done: true }))
    await findButton('Undo set 1')
    leave()

    expect(weight()).toHaveValue('90')
    await expectStored(id, { weightKg: 90, reps: 3, done: true })
  })

  it('shows the number again when putting it back failed, and finishing does it', async () => {
    const { id, user, press } = await squat()
    vi.spyOn(repo, 'putBackSet').mockRejectedValueOnce(new Error('disk full'))
    await user.click(weight())
    await press(BACKSPACES)
    await screen.findByRole('alert')

    leave()
    expect(weight()).toHaveValue('100')
    await user.click(button('Finish workout'))

    await screen.findByText('Today screen')
    expect(await storedSets(id)).toMatchObject([{ weightKg: 100, reps: 5 }])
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
    await pause()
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

describe('a screen that was left while it works', () => {
  /** With a link to leave by, and a screen before it. */
  function renderBetween(id: number) {
    render(
      <MemoryRouter initialEntries={['/', '/history', `/workout/${id}`]}>
        <AppProviders>
          <Routes>
            <Route path="/" element={<p>Today screen</p>} />
            <Route path="/history" element={<p>History screen</p>} />
            <Route path="/exercises" element={<p>Exercises screen</p>} />
            <Route path="/workout/:id" element={<Workout />} />
          </Routes>
          <Link to="/exercises">Exercises</Link>
        </AppProviders>
      </MemoryRouter>,
    )
    return userEvent.setup()
  }

  it('does not go to Today once the workout is finished', async () => {
    const id = await squatSet({ done: true })
    let finish!: () => void
    vi.spyOn(repo, 'finishWorkout').mockReturnValue(new Promise((resolve) => (finish = resolve)))
    const user = renderBetween(id)
    await user.click(await findButton('Finish workout'))
    await waitFor(() => expect(repo.finishWorkout).toHaveBeenCalled())

    await user.click(screen.getByRole('link', { name: 'Exercises' }))
    await act(async () => finish())

    expect(screen.getByText('Exercises screen')).toBeInTheDocument()
  })

  it('does not go back once the last set, and with it the workout, is deleted', async () => {
    const id = await finishedWorkout([['Squat', 100, 5]])
    let finish!: () => void
    vi.spyOn(repo, 'deleteSet').mockReturnValue(new Promise((resolve) => (finish = resolve)))
    const user = renderBetween(id)
    await user.click(await findButton('Delete set 1'))
    await readDialog()
    await user.click(button('Delete workout'))
    await waitFor(() => expect(repo.deleteSet).toHaveBeenCalled())

    await user.click(screen.getByRole('link', { name: 'Exercises' }))
    await act(async () => finish())

    expect(screen.getByText('Exercises screen')).toBeInTheDocument()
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
    await user.type(field, '345')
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
    await pause()
    await user.click(await findButton('Confirm set 1'))
    await findButton('Undo set 1')

    expect(screen.queryByRole('button', { name: 'Finish workout' })).not.toBeInTheDocument()
    expect(screen.queryByRole('timer')).not.toBeInTheDocument()
    await user.type(reps(), '50')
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

    await user.type(await findReps(), '50')
    view.unmount()

    expect(await storedSets(id)).toMatchObject([{ reps: 50 }])
  })

  it('keeps what was typed into a done set when finishing at once', async () => {
    const id = await squatSet({ done: true })
    const user = userEvent.setup()
    renderWorkout(id)

    await user.type(await findReps(), '50')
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

    // Something else that works.
    fireEvent.click(button('Add set'))

    await findButton('Confirm set 2')
    expect(screen.getByRole('alert')).toBeInTheDocument()
  })

  it('clears once the failed value is emptied, which keeps the one before', async () => {
    const id = await squatSet({ done: true })
    renderWorkout(id)
    await findReps()
    failNextSetUpdate()
    change(reps(), '8')
    await screen.findByRole('alert')

    change(reps(), '')

    await noError()
    await expectStored(id, { reps: 5, done: true })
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

/** A workout with one squat set for each [weightKg, reps, done]. */
async function squatSets(...sets: [number, number, boolean][]) {
  const id = await repo.startWorkout()
  const squat = await exerciseId('Squat')
  for (const [weightKg, count, done] of sets) {
    await repo.updateSet(await repo.addSet(id, squat), { weightKg, reps: count, done })
  }
  return id
}

const storedWeights = async (id: number) => (await storedSets(id)).map((set) => set.weightKg)
const question = () => screen.queryByRole('alertdialog')

describe('a double tap on the delete button', () => {
  const sets: [number, number, boolean][] = [
    [100, 5, false],
    [105, 5, false],
    [110, 5, false],
  ]

  /** Deletes the first set with a tap at 1000 ms, and waits for the next to take its place. */
  async function deleteFirst() {
    const id = await squatSets(...sets)
    renderWorkout(id)
    await findReps(3)
    tapAt(button('Delete set 1'), { time: 1000 })
    await waitFor(() => expect(screen.queryByRole('textbox', { name: 'Set 3 reps' })).toBeNull())
    return id
  }

  it.each([120, 200, 300, 499])('deletes one set when the taps are %d ms apart', async (gap) => {
    const id = await deleteFirst()

    tapAt(button('Delete set 1'), { x: 310, y: 210, time: 1000 + gap })

    await act(() => storedSets(id))
    expect(await storedWeights(id)).toEqual([105, 110])
  })

  it('counts from the last tap, so that three deletes only one', async () => {
    const id = await deleteFirst()

    tapAt(button('Delete set 1'), { time: 1300 })
    tapAt(button('Delete set 1'), { time: 1600 })

    await act(() => storedSets(id))
    expect(await storedWeights(id)).toEqual([105, 110])
  })

  it.each([
    ['a tap elsewhere at once', { y: 264, time: 1150 }],
    ['a tap at the same place later', { time: 1600 }],
  ])('leaves %s to delete another', async (_, tap) => {
    const id = await deleteFirst()

    tapAt(button('Delete set 2'), tap)

    await waitFor(async () => expect(await storedWeights(id)).toEqual([105]))
  })

  it('does not press "Add set" when that takes the place of the last row', async () => {
    const id = await squatSets(...sets)
    renderWorkout(id)
    await findReps(3)
    tapAt(button('Delete set 3'), { time: 1000 })
    await waitFor(() => expect(screen.queryByRole('textbox', { name: 'Set 3 reps' })).toBeNull())

    tapAt(button('Add set'), { time: 1200 })
    await act(() => storedSets(id))
    expect(await storedWeights(id)).toEqual([100, 105])

    tapAt(button('Add set'), { time: 1700 })
    await waitFor(async () => expect(await storedWeights(id)).toEqual([100, 105, 105]))
  })

  it('leaves the keyboard alone', async () => {
    const id = await deleteFirst()

    // A click without a pointer, as Enter makes.
    fireEvent.click(button('Delete set 1'))

    await waitFor(async () => expect(await storedWeights(id)).toEqual([110]))
  })
})

describe('deleting a confirmed set', () => {
  it('asks first, naming the set and exercise, and keeps it if refused', async () => {
    const id = await squatSets([100, 5, false], [105, 5, true])
    const user = userEvent.setup()
    renderWorkout(id)

    await user.click(await findButton('Delete set 2'))

    expect(await screen.findByRole('alertdialog')).toHaveAccessibleName('Delete set 2 of Squat?')
    expect(question()).toHaveAccessibleDescription(
      "You have confirmed this set. This can't be undone.",
    )
    await readDialog()
    await user.click(button('Cancel'))
    await waitFor(() => expect(button('Delete set 2')).toHaveFocus())
    expect(await storedWeights(id)).toEqual([100, 105])
  })

  it('deletes it once agreed, and moves the focus to the heading', async () => {
    const id = await squatSets([100, 5, false], [105, 5, true])
    const user = userEvent.setup()
    renderWorkout(id)

    await user.click(await findButton('Delete set 2'))
    await readDialog()
    await user.click(button('Delete set'))

    await waitFor(async () => expect(await storedWeights(id)).toEqual([100]))
    await waitFor(() => expect(screen.getByRole('heading', { level: 1 })).toHaveFocus())
    expect(question()).not.toBeInTheDocument()
  })

  it('does not hold up deletions that need no question', async () => {
    const id = await squatSets([100, 5, true], [105, 5, false])
    renderWorkout(id)
    await findReps(2)

    fireEvent.click(button('Delete set 1'))
    fireEvent.click(button('Delete set 2'))

    await screen.findByRole('alertdialog')
    await waitFor(async () => expect(await storedWeights(id)).toEqual([100]))
    expect(question()).toBeInTheDocument()
  })

  it('names the next set as it is once the one before has gone', async () => {
    const id = await squatSets([100, 5, true], [105, 5, true])
    const user = userEvent.setup()
    renderWorkout(id)
    await findReps(2)

    fireEvent.click(button('Delete set 1'))
    fireEvent.click(button('Delete set 2'))
    expect(await readDialog()).toHaveAccessibleName('Delete set 1 of Squat?')
    await user.click(button('Delete set'))

    await waitFor(async () => expect(await storedWeights(id)).toEqual([105]))
    expect(await screen.findByRole('alertdialog')).toHaveAccessibleName('Delete set 1 of Squat?')
    await readDialog()
    await user.click(button('Delete set'))
    await waitFor(async () => expect(await storedWeights(id)).toEqual([]))
  })

  it('changes nothing if the set has gone meanwhile', async () => {
    const id = await squatSets([100, 5, true], [105, 5, true])
    const [first] = await storedSets(id)
    const user = userEvent.setup()
    renderWorkout(id)
    await user.click(await findButton('Delete set 1'))
    await readDialog()

    await act(() => repo.deleteSet(first.id))
    await user.click(button('Delete set'))

    await act(() => storedSets(id))
    expect(await storedWeights(id)).toEqual([105])
    expect(question()).not.toBeInTheDocument()
  })

  it('asks about the workout too if the set has become the last of a finished one', async () => {
    const id = await squatSets([100, 5, true], [105, 5, true])
    await repo.finishWorkout(id)
    const [, second] = await storedSets(id)
    const user = userEvent.setup()
    renderWorkout(id)
    await user.click(await findButton('Delete set 1'))
    expect(await readDialog()).toHaveAccessibleName('Delete set 1 of Squat?')

    await act(() => repo.deleteSet(second.id))
    await user.click(button('Delete set'))

    expect(await screen.findByRole('alertdialog')).toHaveAccessibleName(/^Delete the workout of /)
    expect(await storedWeights(id)).toEqual([100])
  })
})

describe('a double tap on "Delete set" in the question', () => {
  it.each(['Delete set 2', 'Confirm set 2', 'Undo set 1'])('does not press %s', async (behind) => {
    const id = await squatSets([90, 5, true], [100, 5, true], [105, 5, false])
    renderWorkout(id)
    fireEvent.click(await findButton('Delete set 2'))
    await readDialog()
    const time = performance.now()

    tapAt(button('Delete set'), { time })
    await waitFor(async () => expect(await storedWeights(id)).toEqual([90, 105]))
    await findButton('Confirm set 2')
    tapAt(button(behind), { time: time + 300 })

    await act(() => storedSets(id))
    expect(await storedSets(id)).toMatchObject([{ done: true }, { done: false }])
    expect(question()).not.toBeInTheDocument()
  })
})

describe('a double tap on something that goes away', () => {
  const twoSets: [number, number, boolean][] = [
    [100, 5, true],
    [105, 5, false],
  ]
  const unchanged = [{ weightKg: 100, done: true }, { weightKg: 105, done: false }]
  // At the right of a row, or beside that.
  const behind = ['Delete set 2', 'Undo set 1']

  it.each(behind)('does not press %s behind the rest timer', async (name) => {
    const id = await squatSets(...twoSets)
    startRest(id, Date.now())
    renderWorkout(id)

    tapAt(await findButton('Dismiss rest timer'), { time: 1000 })
    expect(screen.queryByRole('timer')).not.toBeInTheDocument()
    tapAt(button(name), { time: 1300 })

    await act(() => storedSets(id))
    expect(await storedSets(id)).toMatchObject(unchanged)
    clearRest(id)
  })

  it.each(behind)('does not press %s behind the save error', async (name) => {
    const id = await squatSets(...twoSets)
    renderWorkout(id)
    await findReps(2)
    failNextSetUpdate()
    change(reps(2), '8')

    tapAt(await findButton('Dismiss error'), { time: 1000 })
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    tapAt(button(name), { time: 1300 })

    await act(() => storedSets(id))
    expect(await storedSets(id)).toMatchObject(unchanged)
  })

  it('does not delete the set that picking an exercise has just added', async () => {
    const id = await repo.startWorkout()
    renderWorkout(id)
    fireEvent.click(await findButton('Add exercise'))

    tapAt(button('Squat'), { time: 1000 })
    tapAt(await findButton('Delete set 1'), { time: 1300 })

    await act(() => storedSets(id))
    expect(await storedSets(id)).toHaveLength(1)
  })
})

describe('tapping "Add set" quickly', () => {
  it('adds a set for every tap on it, wherever it has moved to', async () => {
    const id = await squatSets([100, 5, false])
    renderWorkout(id)
    const add = await findButton('Add set')

    for (const [index, y] of [200, 260, 320, 380, 440].entries()) {
      tapAt(add, { y, time: 1000 + index * 150 })
    }

    await waitFor(async () => expect(await storedSets(id)).toHaveLength(6))
  })
})

describe('a double tap on "Finish workout"', () => {
  it('does not press anything on the next screen', async () => {
    const id = await squatSets([100, 5, true])
    renderWorkout(id)

    tapAt(await findButton('Finish workout'), { time: 1000 })
    const next = await screen.findByText('Today screen')

    expect(tapAt(next, { time: 1300 })).toBe(false)
    expect(tapAt(next, { time: 1900 })).toBe(true)
  })
})

describe('a double tap on the confirm button', () => {
  it('leaves the set confirmed, and a later tap undoes it', async () => {
    const id = await squatSet()
    renderWorkout(id)

    tapAt(await findButton('Confirm set 1'), { time: 1000 })
    tapAt(await findButton('Undo set 1'), { time: 1200 })

    await act(() => storedSets(id))
    expect(await storedSets(id)).toMatchObject([{ done: true }])
    tapAt(button('Undo set 1'), { time: 1800 })
    await expectStored(id, { done: false })
  })
})

describe('focusing a field', () => {
  const selection = (field: HTMLElement) => {
    const { selectionStart, selectionEnd } = field as HTMLInputElement
    return [selectionStart, selectionEnd]
  }

  it('selects its contents, so that typing replaces them', async () => {
    const id = await squatSet()
    const user = userEvent.setup()
    renderWorkout(id)

    await user.click(await findReps())
    expect(selection(reps())).toEqual([0, 1])
    await user.keyboard('8')
    await user.click(weight())
    expect(selection(weight())).toEqual([0, 3])
    await user.keyboard('60')

    await expectStored(id, { weightKg: 60, reps: 8 })
  })

  it('selects them with the keyboard too', async () => {
    const id = await squatSet()
    const user = userEvent.setup()
    renderWorkout(id)
    await user.click(await findReps())

    await user.tab({ shift: true })

    expect(weight()).toHaveFocus()
    expect(selection(weight())).toEqual([0, 3])
  })

  it('selects them once the tap is over, wherever that put the cursor', async () => {
    const id = await squatSet()
    renderWorkout(id)
    const field = (await screen.findByRole('textbox', {
      name: 'Set 1 weight (kg)',
    })) as HTMLInputElement

    fireEvent.pointerDown(field)
    act(() => field.focus())
    field.setSelectionRange(1, 1)
    fireEvent.click(field)

    expect(selection(field)).toEqual([0, 3])
  })

  it('lets a second tap place the cursor', async () => {
    const id = await squatSet()
    const user = userEvent.setup()
    renderWorkout(id)
    await user.click(await findReps())
    await user.click(weight())

    await user.pointer({ keys: '[MouseLeft]', target: weight(), offset: 1 })

    expect(selection(weight())).toEqual([1, 1])
  })
})

describe('a change made in another tab', () => {
  /** Writes to the first set without this screen's knowledge. */
  async function changeElsewhere(id: number, patch: Parameters<typeof repo.updateSet>[1]) {
    const [set] = await storedSets(id)
    await act(() => repo.updateSet(set.id, patch))
  }

  /** Waits until the screen has what is stored, which its Undo button tells. */
  async function markDoneElsewhere(id: number, patch: Parameters<typeof repo.updateSet>[1] = {}) {
    await changeElsewhere(id, { ...patch, done: true })
    await findButton('Undo set 1')
  }

  it('is shown, in the same inputs', async () => {
    const id = await squatSet()
    renderWorkout(id)
    const field = await findReps()

    await changeElsewhere(id, { weightKg: 62.5, reps: 8 })

    await waitFor(() => expect(weight()).toHaveValue('62.5'))
    expect(reps()).toHaveValue('8')
    expect(reps()).toBe(field)
  })

  it('fills in a set that was blank', async () => {
    const id = await workoutWith('Pull-up')
    renderWorkout(id)
    await findReps()

    await changeElsewhere(id, { reps: 8 })

    await waitFor(() => expect(reps()).toHaveValue('8'))
    expect(weight()).toHaveValue('0')
  })

  it('is not written back by confirming', async () => {
    const id = await squatSet()
    renderWorkout(id)
    await findReps()
    await changeElsewhere(id, { reps: 8 })
    await waitFor(() => expect(reps()).toHaveValue('8'))

    fireEvent.click(button('Confirm set 1'))

    await expectStored(id, { reps: 8, done: true })
  })

  it('waits while the field has the focus', async () => {
    const id = await squatSet()
    renderWorkout(id)
    const field = await findReps()
    act(() => field.focus())

    await markDoneElsewhere(id, { reps: 8 })
    expect(field).toHaveValue('5')

    act(() => field.blur())
    expect(field).toHaveValue('8')
  })

  it('gives way to what is typed over it', async () => {
    const id = await squatSet()
    renderWorkout(id)
    const field = await findReps()
    act(() => field.focus())
    await markDoneElsewhere(id, { reps: 8 })

    change(field, '9')
    await expectStored(id, { reps: 9 })
    act(() => field.blur())

    expect(field).toHaveValue('9')
  })

  it('does not replace a value that failed to save', async () => {
    const id = await squatSet()
    renderWorkout(id)
    await findReps()
    failNextSetUpdate()
    change(reps(), '9')
    await screen.findByRole('alert')

    await markDoneElsewhere(id, { reps: 8, weightKg: 90 })

    await waitFor(() => expect(weight()).toHaveValue('90'))
    expect(reps()).toHaveValue('9')
  })

  it.each(['62.', '62,5', '1,00'])('is not mistaken for this field\'s own %j', async (text) => {
    const id = await squatSet()
    const user = userEvent.setup()
    renderWorkout(id)

    await user.type(await screen.findByRole('textbox', { name: 'Set 1 weight (kg)' }), text)
    act(() => weight().blur())
    await markDoneElsewhere(id)

    expect(weight()).toHaveValue(text)
  })
})

describe('finishing with a change that was not saved', () => {
  const finished = async (id: number) => (await repo.getWorkout(id))!.finishedAt !== null

  /** Makes every write of a set fail until the returned function is called. */
  function failSetUpdates() {
    const fail = () => {
      throw new Error('disk full')
    }
    db.sets.hook('updating', fail)
    return () => db.sets.hook('updating').unsubscribe(fail)
  }

  it('does not finish while it still fails, says so, and can be tried again', async () => {
    const id = await squatSet({ done: true })
    renderWorkout(id)
    await findReps()
    const recover = failSetUpdates()
    change(reps(), '8')
    await screen.findByRole('alert')

    fireEvent.click(button('Finish workout'))

    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Workout not finished'))
    expect(await finished(id)).toBe(false)
    recover()
    fireEvent.click(button('Finish workout'))
    expect(await screen.findByText('Today screen')).toBeInTheDocument()
    expect(await storedSets(id)).toMatchObject([{ reps: 8, done: true }])
  })

  it('saves it even if the error was dismissed', async () => {
    const id = await squatSet({ done: true })
    renderWorkout(id)
    await findReps()
    failNextSetUpdate()
    change(reps(), '8')
    await screen.findByRole('alert')
    fireEvent.click(button('Dismiss error'))

    fireEvent.click(button('Finish workout'))

    expect(await screen.findByText('Today screen')).toBeInTheDocument()
    expect(await storedSets(id)).toMatchObject([{ reps: 8 }])
  })

  it('waits for a write that is still in flight, and fails', async () => {
    const id = await squatSet({ done: true })
    renderWorkout(id)
    await findReps()
    failNextSetUpdate()

    change(reps(), '8')
    fireEvent.click(button('Finish workout'))

    expect(await screen.findByText('Today screen')).toBeInTheDocument()
    expect(await storedSets(id)).toMatchObject([{ reps: 8 }])
  })

  it('retries a failed confirm, so that the set is not removed', async () => {
    const id = await squatSet()
    renderWorkout(id)
    await findReps()
    failNextSetUpdate()
    fireEvent.click(button('Confirm set 1'))
    await screen.findByRole('alert')

    fireEvent.click(button('Finish workout'))

    expect(await screen.findByText('Today screen')).toBeInTheDocument()
    expect(await storedSets(id)).toMatchObject([{ done: true }])
  })

  it('retries a failed deletion, and then no longer reports it', async () => {
    const id = await squatSets([100, 5, true], [105, 5, true], [110, 5, false])
    vi.spyOn(repo, 'deleteSet').mockRejectedValueOnce(new Error('full'))
    renderWorkout(id)
    fireEvent.click(await findButton('Delete set 1'))
    await readDialog()
    fireEvent.click(button('Delete set'))
    await screen.findByRole('alert')

    fireEvent.click(button('Finish workout'))

    await waitFor(() => expect(question()).toHaveAccessibleName('Finish workout?'))
    expect(screen.queryByText(/^Couldn't save/)).not.toBeInTheDocument()
    await readDialog()
    fireEvent.click(button('Finish'))
    expect(await screen.findByText('Today screen')).toBeInTheDocument()
    expect(await storedWeights(id)).toEqual([105])
  })
})

describe('after the workout could not be finished', () => {
  const alert = () => screen.getByRole('alert')

  /** A failed edit, then a failed attempt to finish. Returns how to end the failures. */
  async function failToFinish() {
    const id = await squatSets([100, 5, true])
    renderWorkout(id)
    await findReps()
    const fail = () => {
      throw new Error('disk full')
    }
    db.sets.hook('updating', fail)
    change(reps(), '8')
    await screen.findByRole('alert')
    fireEvent.click(button('Finish workout'))
    await waitFor(() => expect(alert()).toHaveTextContent('Workout not finished'))
    return () => db.sets.hook('updating').unsubscribe(fail)
  }

  it('says nothing about finishing in a later error, once dismissed', async () => {
    const recover = await failToFinish()

    fireEvent.click(button('Dismiss error'))
    change(reps(), '9')

    await screen.findByRole('alert')
    recover()
    expect(alert()).toHaveTextContent(/^Couldn't save your last change/)
  })

  it('says nothing about finishing in a later error, once everything was saved', async () => {
    const recover = await failToFinish()
    recover()
    change(reps(), '9')
    await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument())

    failNextSetUpdate()
    change(reps(), '10')

    await screen.findByRole('alert')
    expect(alert()).toHaveTextContent(/^Couldn't save your last change/)
  })
})

describe('a deletion that failed', () => {
  async function failToDelete() {
    const id = await squatSets([100, 5, false], [105, 5, true])
    vi.spyOn(repo, 'deleteSet').mockRejectedValueOnce(new Error('full'))
    renderWorkout(id)
    fireEvent.click(await findButton('Delete set 1'))
    await screen.findByRole('alert')
    return id
  }

  it('is forgotten once the set is confirmed', async () => {
    const id = await failToDelete()

    fireEvent.click(button('Confirm set 1'))
    await findButton('Undo set 1')
    await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument())
    fireEvent.click(button('Finish workout'))

    expect(await screen.findByText('Today screen')).toBeInTheDocument()
    expect(await storedWeights(id)).toEqual([100, 105])
  })

  it('is forgotten even if that change fails too, and is tried again', async () => {
    const id = await failToDelete()
    failNextSetUpdate()
    fireEvent.click(button('Confirm set 1'))
    // Read after the write has failed.
    await act(() => storedSets(id))

    fireEvent.click(button('Finish workout'))

    expect(await screen.findByText('Today screen')).toBeInTheDocument()
    expect(await storedSets(id)).toMatchObject([{ weightKg: 100, done: true }, { weightKg: 105 }])
  })
})

describe('finishing while a set is being deleted', () => {
  it('waits, so that a deletion that fails is tried again', async () => {
    const id = await squatSets([100, 5, true], [105, 5, true])
    vi.spyOn(repo, 'deleteSet').mockRejectedValueOnce(new Error('full'))
    renderWorkout(id)
    fireEvent.click(await findButton('Delete set 1'))
    await readDialog()

    fireEvent.click(button('Delete set'))
    await act(async () => {})
    fireEvent.click(button('Finish workout'))

    expect(await screen.findByText('Today screen')).toBeInTheDocument()
    expect(await storedWeights(id)).toEqual([105])
  })
})

describe('the date of an active workout', () => {
  const at = (day: number, hour: number) => new Date(2026, 11, day, hour).getTime()

  it.each([
    ['is shown when it started on an earlier day', at(23, 18), at(25, 9), true],
    ['is left out on the day it started', at(25, 7), at(25, 9), false],
  ])('%s', async (_, started, now, shown) => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(started)
    const id = await repo.startWorkout()
    vi.setSystemTime(now)
    renderWorkout(id)
    await findButton('Finish workout')

    const date = new Date(started).toLocaleDateString(undefined, {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
    })
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(
      shown ? `Workout · ${date}` : 'Workout',
    )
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
