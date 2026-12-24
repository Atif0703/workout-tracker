import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useEffect } from 'react'
import { MemoryRouter, Route, Routes, useNavigate } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AppProviders } from '../components/AppProviders.tsx'
import * as repo from '../db/repo.ts'
import { exerciseId, finishedWorkout, resetDatabase } from '../test/data.ts'
import { readDialog } from '../test/dialog.ts'
import { pause } from '../test/tap.ts'
import { History } from './History.tsx'
import { Workout } from './Workout.tsx'

const at = (year: number, month: number, day: number, hour = 9) =>
  new Date(year, month, day, hour).getTime()

const show = (time: number, options: Intl.DateTimeFormatOptions = {}) =>
  new Date(time).toLocaleDateString(undefined, { day: 'numeric', month: 'short', ...options })

const LAST_YEAR = at(2025, 10, 3)
const DEC_20 = at(2026, 11, 20)

beforeEach(async () => {
  await resetDatabase()
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(at(2026, 11, 24))
})
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

async function workoutAt(time: number, sets: [string, number, number][]) {
  const now = Date.now()
  vi.setSystemTime(time)
  const id = await finishedWorkout(sets)
  vi.setSystemTime(now)
  return id
}

/** Goes back as the phone's own gesture does, which no dialog can stop. */
let swipeBack: () => void

function Gesture() {
  const navigate = useNavigate()
  useEffect(() => {
    swipeBack = () => void navigate(-1)
  }, [navigate])
  return null
}

function renderAt(...entries: string[]) {
  render(
    <MemoryRouter initialEntries={entries}>
      <AppProviders>
        <Gesture />
        <Routes>
          <Route path="/" element={<p>Today screen</p>} />
          <Route path="/history" element={<History />} />
          <Route path="/workout/:id" element={<Workout />} />
        </Routes>
      </AppProviders>
    </MemoryRouter>,
  )
  return userEvent.setup()
}

const rows = async () => within(await screen.findByRole('list')).getAllByRole('listitem')
const findButton = (name: string) => screen.findByRole('button', { name })
const deleteButton = (date: string) => findButton(`Delete workout of ${date}`)
const workoutLink = (date: string) =>
  screen.findByRole('link', { name: (name) => name.startsWith(date) })
const dialog = () => screen.queryByRole('alertdialog')
const findDialog = () => screen.findByRole('alertdialog')
const heading = (name: string) => screen.findByRole('heading', { level: 1, name })

describe('History', () => {
  it('says when there are no finished workouts, leaving out the active one', async () => {
    await repo.addSet(await repo.startWorkout(), await exerciseId('Squat'))

    renderAt('/history')

    expect(await screen.findByText('No finished workouts yet.')).toBeInTheDocument()
    expect(screen.queryByRole('listitem')).not.toBeInTheDocument()
  })

  it('does not claim to be empty while loading', () => {
    renderAt('/history')

    expect(screen.getByRole('heading', { name: 'History' })).toBeInTheDocument()
    expect(screen.queryByText('No finished workouts yet.')).not.toBeInTheDocument()
  })

  it('lists finished workouts newest first, with date, exercises and set count', async () => {
    await workoutAt(LAST_YEAR, [['Squat', 100, 5]])
    await workoutAt(DEC_20, [
      ['Squat', 100, 5],
      ['Bench Press', 60, 8],
      ['Squat', 105, 3],
    ])

    renderAt('/history')

    const [newer, older] = await rows()
    expect(newer).toHaveTextContent(show(DEC_20))
    expect(newer).not.toHaveTextContent('2026')
    expect(newer).toHaveTextContent('Squat, Bench Press')
    expect(newer).toHaveTextContent('3 sets')
    expect(older).toHaveTextContent(show(LAST_YEAR, { year: 'numeric' }))
    expect(older).toHaveTextContent('1 set')
    expect(older).not.toHaveTextContent('1 sets')
  })

  it('shows only the set count when no set is done', async () => {
    const id = await workoutAt(DEC_20, [['Squat', 100, 5]])
    const [set] = await repo.getWorkoutSets(id)
    await repo.updateSet(set.id, { done: false })

    renderAt('/history')

    const [row] = await rows()
    expect(row).toHaveTextContent('0 sets')
    expect(row.querySelectorAll('p')).toHaveLength(1)
  })

  it('tells apart the delete buttons of two workouts on one day by time', async () => {
    await workoutAt(at(2026, 11, 20, 8), [['Squat', 100, 5]])
    await workoutAt(at(2026, 11, 20, 18), [['Squat', 100, 5]])

    renderAt('/history')

    const names = (await screen.findAllByRole('button', { name: /^Delete workout of / })).map(
      (button) => button.getAttribute('aria-label'),
    )
    const label = (hour: number) =>
      new Date(at(2026, 11, 20, hour)).toLocaleString(undefined, {
        day: 'numeric',
        month: 'short',
        hour: 'numeric',
        minute: '2-digit',
      })
    expect(names).toEqual([18, 8].map((hour) => `Delete workout of ${label(hour)}`))
  })
})

describe('deleting a workout', () => {
  it('asks first, naming the date, and keeps it if refused', async () => {
    const id = await workoutAt(DEC_20, [['Squat', 100, 5]])
    const user = renderAt('/history')

    await user.click(await deleteButton(show(DEC_20)))

    expect(await findDialog()).toHaveAccessibleName(`Delete the workout of ${show(DEC_20)}?`)
    expect(dialog()).toHaveAccessibleDescription("This can't be undone.")
    await readDialog()
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(dialog()).not.toBeInTheDocument()
    await waitFor(async () => expect(await deleteButton(show(DEC_20))).toHaveFocus())
    expect(await repo.getWorkout(id)).toBeDefined()
    expect(await rows()).toHaveLength(1)
  })

  it('removes it and moves focus to the next row, then the heading', async () => {
    await workoutAt(LAST_YEAR, [['Squat', 100, 5]])
    const newer = await workoutAt(DEC_20, [['Squat', 100, 5]])
    const user = renderAt('/history')

    await user.click(await deleteButton(show(DEC_20)))
    await readDialog()
    await user.click(screen.getByRole('button', { name: 'Delete workout' }))

    await waitFor(async () => expect(await rows()).toHaveLength(1))
    expect(await repo.getWorkout(newer)).toBeUndefined()
    const last = show(LAST_YEAR, { year: 'numeric' })
    expect(await workoutLink(last)).toHaveFocus()

    await pause()
    await user.click(await deleteButton(last))
    await readDialog()
    await user.click(screen.getByRole('button', { name: 'Delete workout' }))

    expect(await screen.findByText('No finished workouts yet.')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'History' })).toHaveFocus()
  })

  it('moves focus to the row above after deleting the bottom one', async () => {
    await workoutAt(LAST_YEAR, [['Squat', 100, 5]])
    await workoutAt(DEC_20, [['Squat', 100, 5]])
    const user = renderAt('/history')

    await user.click(await deleteButton(show(LAST_YEAR, { year: 'numeric' })))
    await readDialog()
    await user.click(screen.getByRole('button', { name: 'Delete workout' }))

    await waitFor(async () => expect(await rows()).toHaveLength(1))
    expect(await workoutLink(show(DEC_20))).toHaveFocus()
  })

  it('says so when it fails', async () => {
    await workoutAt(DEC_20, [['Squat', 100, 5]])
    vi.spyOn(repo, 'deleteWorkout').mockRejectedValue(new Error('full'))
    const user = renderAt('/history')

    await user.click(await deleteButton(show(DEC_20)))
    await readDialog()
    await user.click(screen.getByRole('button', { name: 'Delete workout' }))

    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't delete")
    expect(await rows()).toHaveLength(1)
  })
})

describe('a workout opened from History', () => {
  it('shows its date, and edits save without making it active', async () => {
    const id = await workoutAt(DEC_20, [['Squat', 100, 5]])
    const before = await repo.getWorkout(id)
    const user = renderAt('/history')

    await user.click(await workoutLink(show(DEC_20)))
    expect(await heading(`Workout · ${show(DEC_20)}`)).toBeInTheDocument()
    await user.type(await screen.findByRole('textbox', { name: 'Set 1 reps' }), '50')

    await waitFor(async () => expect((await repo.getWorkoutSets(id))[0].reps).toBe(50))
    expect(await repo.getWorkout(id)).toEqual(before)
    expect(await repo.getActiveWorkout()).toBeUndefined()
    await user.click(screen.getByRole('button', { name: 'Back' }))
    expect(await heading('History')).toBeInTheDocument()
  })

  it('goes to History with Back when opened directly', async () => {
    const id = await workoutAt(DEC_20, [['Squat', 100, 5]])
    const user = renderAt(`/workout/${id}`)

    await user.click(await findButton('Back'))

    expect(await heading('History')).toBeInTheDocument()
  })

  it('has no Back while active', async () => {
    const id = await repo.startWorkout()
    renderAt(`/workout/${id}`)

    await findButton('Add exercise')

    expect(screen.queryByRole('button', { name: 'Back' })).not.toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(/^Workout$/)
  })
})

describe('deleting the last set of a finished workout', () => {
  it('asks first and keeps everything if refused', async () => {
    const id = await workoutAt(DEC_20, [['Squat', 100, 5]])
    const user = renderAt(`/workout/${id}`)

    await user.click(await findButton('Delete set 1'))

    expect(await findDialog()).toHaveAccessibleName(`Delete the workout of ${show(DEC_20)}?`)
    expect(dialog()).toHaveAccessibleDescription(
      "This is the last set, so the workout will be deleted too. This can't be undone.",
    )
    await readDialog()
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    await waitFor(async () => expect(await findButton('Delete set 1')).toHaveFocus())
    expect(await repo.getWorkoutSets(id)).toHaveLength(1)
  })

  it('asks again after a refusal: the refused deletion does not hold up the next', async () => {
    const id = await workoutAt(DEC_20, [['Squat', 100, 5]])
    const user = renderAt('/', `/workout/${id}`)

    await user.click(await findButton('Delete set 1'))
    await readDialog()
    await user.keyboard('{Escape}')
    expect(dialog()).not.toBeInTheDocument()
    await user.click(await findButton('Delete set 1'))
    await readDialog()
    await user.click(screen.getByRole('button', { name: 'Delete workout' }))

    expect(await screen.findByText('Today screen')).toBeInTheDocument()
    expect(await repo.getWorkout(id)).toBeUndefined()
  })

  it('asks once on a double tap', async () => {
    const id = await workoutAt(DEC_20, [['Squat', 100, 5]])
    renderAt(`/workout/${id}`)
    const deleteSet = await findButton('Delete set 1')

    fireEvent.click(deleteSet)
    fireEvent.click(deleteSet)
    await findDialog()
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    await act(() => repo.getWorkoutSets(id))

    expect(dialog()).not.toBeInTheDocument()
  })

  it('takes the question away, and keeps the set, when the screen is left', async () => {
    const id = await workoutAt(DEC_20, [['Squat', 100, 5]])
    const user = renderAt('/history', `/workout/${id}`)
    await user.click(await findButton('Delete set 1'))
    await findDialog()

    act(() => swipeBack())

    expect(dialog()).not.toBeInTheDocument()
    await waitFor(async () => expect(await heading('History')).toHaveFocus())
    expect(await repo.getWorkoutSets(id)).toHaveLength(1)
  })

  it('never asks once the screen has been left', async () => {
    const id = await workoutAt(DEC_20, [['Squat', 100, 5]])
    const read = repo.getWorkoutSets
    const user = renderAt('/history', `/workout/${id}`)
    const deleteSet = await findButton('Delete set 1')
    let release = () => {}
    const held = new Promise<void>((resolve) => (release = resolve))
    const spy = vi.spyOn(repo, 'getWorkoutSets').mockImplementation(async (workoutId) => {
      await held
      return read(workoutId)
    })

    await user.click(deleteSet)
    await waitFor(() => expect(spy).toHaveBeenCalled())
    act(() => swipeBack())
    await heading('History')
    await act(async () => {
      release()
      await read(id)
    })

    expect(dialog()).not.toBeInTheDocument()
    expect(await read(id)).toHaveLength(1)
  })

  it('moves the focus to the heading of the screen it returns to', async () => {
    const id = await workoutAt(DEC_20, [['Squat', 100, 5]])
    const user = renderAt('/history', `/workout/${id}`)

    await user.click(await findButton('Delete set 1'))
    await readDialog()
    await user.click(screen.getByRole('button', { name: 'Delete workout' }))

    await waitFor(async () => expect(await heading('History')).toHaveFocus())
  })

  it('deletes the workout and returns to where the user came from', async () => {
    const id = await workoutAt(DEC_20, [['Squat', 100, 5]])
    const user = renderAt('/', `/workout/${id}`)

    await user.click(await findButton('Delete set 1'))
    await readDialog()
    await user.click(screen.getByRole('button', { name: 'Delete workout' }))

    expect(await screen.findByText('Today screen')).toBeInTheDocument()
    expect(screen.queryByText('Workout not found.')).not.toBeInTheDocument()
    expect(await repo.getWorkout(id)).toBeUndefined()
  })

  it('returns to History when it was opened from there', async () => {
    await workoutAt(DEC_20, [['Squat', 100, 5]])
    const user = renderAt('/history')
    await user.click(await workoutLink(show(DEC_20)))

    await user.click(await findButton('Delete set 1'))
    await readDialog()
    await user.click(screen.getByRole('button', { name: 'Delete workout' }))

    expect(await screen.findByText('No finished workouts yet.')).toBeInTheDocument()
  })

  it('asks when both of two sets are deleted without a pause', async () => {
    const id = await workoutAt(DEC_20, [
      ['Squat', 100, 5],
      ['Squat', 105, 3],
    ])
    renderAt(`/workout/${id}`)
    await findButton('Delete set 2')
    const [first, second] = screen.getAllByRole('button', { name: /^Delete set / })

    fireEvent.click(first)
    fireEvent.click(second)

    expect(await readDialog()).toHaveAccessibleName('Delete set 1 of Squat?')
    fireEvent.click(screen.getByRole('button', { name: 'Delete set' }))
    await waitFor(() => expect(dialog()).toHaveAccessibleName(/^Delete the workout of /))
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    await waitFor(() => expect(dialog()).not.toBeInTheDocument())
    expect(await repo.getWorkoutSets(id)).toMatchObject([{ weightKg: 105 }])
    expect(await repo.getWorkout(id)).toBeDefined()
  })

  it('still deletes other sets after one deletion fails', async () => {
    const id = await workoutAt(DEC_20, [
      ['Squat', 100, 5],
      ['Squat', 105, 3],
      ['Squat', 110, 1],
    ])
    vi.spyOn(repo, 'deleteSet').mockRejectedValueOnce(new Error('full'))
    renderAt(`/workout/${id}`)
    await findButton('Delete set 3')
    const [first, second] = screen.getAllByRole('button', { name: /^Delete set / })

    fireEvent.click(first)
    fireEvent.click(second)
    // Each set is confirmed, so each asks.
    await readDialog()
    fireEvent.click(screen.getByRole('button', { name: 'Delete set' }))
    await waitFor(() => expect(dialog()).toHaveAccessibleName('Delete set 2 of Squat?'))
    await readDialog()
    fireEvent.click(screen.getByRole('button', { name: 'Delete set' }))

    await waitFor(async () =>
      expect((await repo.getWorkoutSets(id)).map((set) => set.weightKg)).toEqual([100, 110]),
    )
    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't save")
  })

  it('ignores further deletes and Back while the workout is being deleted', async () => {
    const id = await workoutAt(DEC_20, [['Squat', 100, 5]])
    const deleteSet = repo.deleteSet
    let release = () => {}
    const held = new Promise<void>((resolve) => (release = resolve))
    const spy = vi.spyOn(repo, 'deleteSet').mockImplementation(async (setId) => {
      await held
      await deleteSet(setId)
    })
    // Going back twice would pass Today and reach History.
    const user = renderAt('/history', '/', `/workout/${id}`)

    await user.click(await findButton('Delete set 1'))
    await readDialog()
    await user.click(screen.getByRole('button', { name: 'Delete workout' }))
    await waitFor(() => expect(spy).toHaveBeenCalled())
    await user.click(screen.getByRole('button', { name: 'Delete set 1' }))
    await user.click(screen.getByRole('button', { name: 'Back' }))
    expect(screen.getByRole('button', { name: 'Delete set 1' })).toBeInTheDocument()
    await act(async () => release())

    expect(await screen.findByText('Today screen')).toBeInTheDocument()
    expect(dialog()).not.toBeInTheDocument()
    expect(spy).toHaveBeenCalledOnce()
  })

  it('asks only about the set while others remain', async () => {
    const id = await workoutAt(DEC_20, [
      ['Squat', 100, 5],
      ['Squat', 105, 3],
    ])
    const user = renderAt(`/workout/${id}`)

    await user.click(await findButton('Delete set 2'))
    expect(await readDialog()).toHaveAccessibleName('Delete set 2 of Squat?')
    await user.click(screen.getByRole('button', { name: 'Delete set' }))

    await waitFor(async () => expect(await repo.getWorkoutSets(id)).toHaveLength(1))
    expect(dialog()).not.toBeInTheDocument()
  })

  it('stays on the workout and says so when it fails', async () => {
    const id = await workoutAt(DEC_20, [['Squat', 100, 5]])
    vi.spyOn(repo, 'deleteSet').mockRejectedValue(new Error('full'))
    const user = renderAt(`/workout/${id}`)

    await user.click(await findButton('Delete set 1'))
    await readDialog()
    await user.click(screen.getByRole('button', { name: 'Delete workout' }))

    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't save")
    expect(screen.getByRole('button', { name: 'Delete set 1' })).toBeInTheDocument()
  })

  it('does not ask or delete the workout while it is active', async () => {
    const id = await repo.startWorkout()
    await repo.addSet(id, await exerciseId('Squat'))
    const user = renderAt(`/workout/${id}`)

    await user.click(await findButton('Delete set 1'))

    await waitFor(async () => expect(await repo.getWorkoutSets(id)).toHaveLength(0))
    expect(dialog()).not.toBeInTheDocument()
    expect(await repo.getWorkout(id)).toBeDefined()
    expect(await findButton('Add exercise')).toBeInTheDocument()
  })
})
