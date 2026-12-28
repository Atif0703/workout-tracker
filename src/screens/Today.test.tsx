import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useParams } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AppProviders } from '../components/AppProviders.tsx'
import { db } from '../db/db.ts'
import * as repo from '../db/repo.ts'
import { getRestStart, startRest } from '../lib/restTimers.ts'
import { exerciseId, finishedWorkout, resetDatabase } from '../test/data.ts'
import { readDialog } from '../test/dialog.ts'
import { tapAt } from '../test/tap.ts'
import { Today } from './Today.tsx'

beforeEach(resetDatabase)
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

function WorkoutStub() {
  return <p>Opened workout {useParams().id}</p>
}

function RoutineStub() {
  return <p>Editing routine {useParams().id ?? 'new'}</p>
}

function renderToday() {
  render(
    <MemoryRouter>
      <AppProviders>
        <Routes>
          <Route path="/" element={<Today />} />
          <Route path="/workout/:id" element={<WorkoutStub />} />
          <Route path="/routines/new" element={<RoutineStub />} />
          <Route path="/routines/:id" element={<RoutineStub />} />
        </Routes>
      </AppProviders>
    </MemoryRouter>,
  )
}

describe('Today', () => {
  it('starts a workout and opens it', async () => {
    const user = userEvent.setup()
    renderToday()

    await user.click(await screen.findByRole('button', { name: 'Start workout' }))

    const active = await repo.getActiveWorkout()
    expect(await screen.findByText(`Opened workout ${active!.id}`)).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Resume workout' })).not.toBeInTheDocument()
  })

  it('presses nothing on the workout screen when "Start workout" is double-tapped', async () => {
    renderToday()

    tapAt(await screen.findByRole('button', { name: 'Start workout' }), { time: 1000 })

    expect(tapAt(await screen.findByText(/^Opened workout /), { time: 1300 })).toBe(false)
  })

  it('resumes the active workout', async () => {
    const id = await repo.startWorkout()
    const user = userEvent.setup()
    renderToday()

    await user.click(await screen.findByRole('link', { name: 'Resume workout' }))

    expect(screen.getByText(`Opened workout ${id}`)).toBeInTheDocument()
  })

  it('does not offer to start while a workout is active', async () => {
    await repo.startWorkout()
    renderToday()

    await screen.findByRole('link', { name: 'Resume workout' })
    expect(screen.queryByRole('button', { name: 'Start workout' })).not.toBeInTheDocument()
  })

  it('says so when there is no finished workout', async () => {
    renderToday()

    expect(await screen.findByText('No finished workouts yet.')).toBeInTheDocument()
  })

  it('summarises the last finished workout', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(new Date(2026, 11, 20, 12).getTime())
    await finishedWorkout([['Deadlift', 140, 3]])
    vi.spyOn(Date, 'now').mockReturnValue(new Date(2026, 11, 22, 12).getTime())
    await finishedWorkout([
      ['Squat', 100, 5],
      ['Squat', 100, 5],
      ['Bench Press', 60, 8],
    ])
    renderToday()

    const summary = await screen.findByRole('region', { name: 'Last workout' })

    const date = new Date(2026, 11, 22).toLocaleDateString(undefined, {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
    })
    expect(summary).toHaveTextContent(date)
    expect(summary).toHaveTextContent('Squat, Bench Press')
    expect(summary).toHaveTextContent('3 sets')
    expect(summary).not.toHaveTextContent('Deadlift')
  })
})

describe('an active workout from an earlier day', () => {
  const at = (day: number, hour: number, minute = 0) =>
    new Date(2026, 11, day, hour, minute).getTime()
  const dayOf = (time: number) =>
    new Date(time).toLocaleDateString(undefined, {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
    })
  const STARTED = at(23, 18)
  const FRESH = 'Finish it and start a new one'
  const resume = (name: string) => screen.findByRole('link', { name })
  const button = (name: string) => screen.getByRole('button', { name })
  const dialog = () => screen.queryByRole('alertdialog')

  /** Started on the 23rd, with one squat set for each of `done`, and seen on the 25th. */
  async function forgotten(...done: boolean[]) {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(STARTED)
    const id = await repo.startWorkout()
    for (const isDone of done) {
      const set = await repo.addSet(id, await exerciseId('Squat'))
      await repo.updateSet(set, { weightKg: 100, reps: 5, done: isDone })
    }
    vi.setSystemTime(at(25, 9))
    renderToday()
    await resume(`Resume workout from ${dayOf(STARTED)}`)
    return { id, user: userEvent.setup() }
  }

  const expectNewWorkout = async (old: number) => {
    await screen.findByText(/^Opened workout /)
    const active = (await repo.getActiveWorkout())!
    expect(active.id).not.toBe(old)
    expect(active.startedAt).toBe(at(25, 9))
    expect(screen.getByText(`Opened workout ${active.id}`)).toBeInTheDocument()
  }

  it('is resumed under its date', async () => {
    const { id, user } = await forgotten(true)

    await user.click(await resume(`Resume workout from ${dayOf(STARTED)}`))

    expect(screen.getByText(`Opened workout ${id}`)).toBeInTheDocument()
  })

  it('is finished without asking when every set is confirmed, and a new one opens', async () => {
    const { id, user } = await forgotten(true)
    startRest(id, STARTED)

    await user.click(button(FRESH))

    await expectNewWorkout(id)
    expect(await repo.getWorkout(id)).toMatchObject({ startedAt: STARTED, finishedAt: at(25, 9) })
    expect(getRestStart(id)).toBeNull()
  })

  it('is finished once on a double tap, which presses nothing on the next screen', async () => {
    const { id } = await forgotten(true)

    tapAt(button(FRESH), { time: 1000 })
    await expectNewWorkout(id)

    expect(tapAt(screen.getByText(/^Opened workout /), { time: 1300 })).toBe(false)
  })

  it('asks before removing sets that are not confirmed', async () => {
    const { id, user } = await forgotten(true, false)

    await user.click(button(FRESH))

    expect(await readDialog()).toHaveAccessibleName('Finish workout?')
    expect(dialog()).toHaveAccessibleDescription('Sets you have not confirmed will be removed.')
    await user.click(button('Finish'))
    await expectNewWorkout(id)
    expect(await repo.getWorkoutSets(id)).toHaveLength(1)
  })

  it('says that one with nothing confirmed will be discarded', async () => {
    const { id, user } = await forgotten(false)

    await user.click(button(FRESH))

    expect(await readDialog()).toHaveAccessibleName('Discard workout?')
    expect(dialog()).toHaveAccessibleDescription(
      `No sets are confirmed, so the workout from ${dayOf(STARTED)} will be discarded.`,
    )
    await user.click(button('Discard workout'))
    await expectNewWorkout(id)
    expect(await repo.getWorkout(id)).toBeUndefined()
  })

  it('stays as it is when the question is cancelled', async () => {
    const { id, user } = await forgotten(false)

    await user.click(button(FRESH))
    await readDialog()
    await user.click(button('Cancel'))

    await waitFor(() => expect(button(FRESH)).toHaveFocus())
    expect(await repo.getActiveWorkout()).toMatchObject({ id, startedAt: STARTED })
    expect(await repo.getWorkoutSets(id)).toHaveLength(1)
  })

  it('says so when it cannot be finished, and starts nothing', async () => {
    const { id, user } = await forgotten(true)
    vi.spyOn(repo, 'finishWorkout').mockRejectedValue(new Error('full'))

    await user.click(button(FRESH))

    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't finish that workout.")
    expect((await repo.getActiveWorkout())!.id).toBe(id)
  })

  it('is noticed when the app is opened again after being left on this screen', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(STARTED)
    await repo.startWorkout()
    renderToday()
    await resume('Resume workout')
    expect(screen.queryByRole('button', { name: FRESH })).not.toBeInTheDocument()

    vi.setSystemTime(at(25, 9))
    act(() => void document.dispatchEvent(new Event('visibilitychange')))

    expect(await resume(`Resume workout from ${dayOf(STARTED)}`)).toBeInTheDocument()
    expect(button(FRESH)).toBeInTheDocument()
  })
})

describe('routines', () => {
  const button = (name: string) => screen.findByRole('button', { name })
  const REASON = 'Finish your workout to start a routine.'

  /** "Legs" with Squat, last done at 100 kg, and Lunge. */
  async function legs() {
    await finishedWorkout([['Squat', 100, 5]])
    const exerciseIds = [await exerciseId('Squat'), await exerciseId('Lunge')]
    return repo.saveRoutine({ name: 'Legs', exerciseIds })
  }

  it('are explained when there are none, and can be created', async () => {
    const user = userEvent.setup()
    renderToday()

    const section = await screen.findByRole('region', { name: 'Routines' })
    expect(section).toHaveTextContent('Start a list of exercises in one tap.')
    await user.click(screen.getByRole('link', { name: 'New routine' }))

    expect(screen.getByText('Editing routine new')).toBeInTheDocument()
  })

  it('begin with examples on request', async () => {
    const user = userEvent.setup()
    renderToday()

    await user.click(await button('Add examples'))

    expect(await button('Start Push day')).toBeInTheDocument()
    expect(await button('Start Pull day')).toBeInTheDocument()
    expect(await button('Start Leg day')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Routines' })).toHaveFocus()
    expect(screen.queryByRole('button', { name: 'Add examples' })).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'New routine' })).toBeInTheDocument()
  })

  it('say so when the examples cannot be added', async () => {
    vi.spyOn(repo, 'addExampleRoutines').mockRejectedValue(new Error('full'))
    const user = userEvent.setup()
    renderToday()

    await user.click(await button('Add examples'))

    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't add the examples.")
  })

  it('start a workout with their exercises, filled in from last time', async () => {
    await legs()
    const user = userEvent.setup()
    renderToday()
    expect(await screen.findByText('Squat, Lunge')).toBeInTheDocument()

    await user.click(await button('Start Legs'))

    const active = (await repo.getActiveWorkout())!
    expect(await screen.findByText(`Opened workout ${active.id}`)).toBeInTheDocument()
    expect(await repo.getWorkoutSets(active.id)).toMatchObject([
      { exerciseId: await exerciseId('Squat'), weightKg: 100, reps: 5, done: false },
      { exerciseId: await exerciseId('Lunge'), reps: 0, done: false },
    ])
  })

  it('start once on a double tap, which presses nothing on the workout screen', async () => {
    await legs()
    const start = vi.spyOn(repo, 'startRoutine')
    renderToday()
    const control = await button('Start Legs')

    tapAt(control, { time: 1000 })
    tapAt(control, { time: 1200 })

    expect(tapAt(await screen.findByText(/^Opened workout /), { time: 1400 })).toBe(false)
    expect(start).toHaveBeenCalledOnce()
  })

  it('stay on this screen and say so when one cannot be started, then can be', async () => {
    await legs()
    vi.spyOn(repo, 'startRoutine').mockRejectedValueOnce(new Error('full'))
    const user = userEvent.setup()
    renderToday()

    await user.click(await button('Start Legs'))
    expect(await screen.findByRole('alert')).toHaveTextContent(
      "Couldn't start Legs. Please try again.",
    )
    expect(await repo.getActiveWorkout()).toBeUndefined()

    await user.click(await button('Start Legs'))
    expect(await screen.findByText(/^Opened workout /)).toBeInTheDocument()
  })

  it.each([
    ['today', 0],
    ['days ago', 3 * 24 * 60 * 60 * 1000],
  ])('cannot start during a workout from %s, but can be edited', async (_, age) => {
    const id = await legs()
    const now = Date.now()
    vi.spyOn(Date, 'now').mockReturnValue(now - age)
    await repo.startWorkout()
    vi.spyOn(Date, 'now').mockReturnValue(now)
    const user = userEvent.setup()
    renderToday()

    expect(await button('Start Legs')).toBeDisabled()
    expect(await button('Start Legs')).toHaveAccessibleDescription(REASON)
    expect(screen.getByText(REASON)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'New routine' })).toBeInTheDocument()
    await user.click(screen.getByRole('link', { name: 'Edit Legs' }))

    expect(screen.getByText(`Editing routine ${id}`)).toBeInTheDocument()
  })

  it('leave out exercises that no longer exist', async () => {
    await db.routines.add({ name: 'Old', exerciseIds: [9999, await exerciseId('Dip')] })
    await db.routines.add({ name: 'Older', exerciseIds: [9999] })
    renderToday()

    expect(await screen.findByText('Dip')).toBeInTheDocument()
    expect(screen.getByText('No exercises')).toBeInTheDocument()
  })

  it('say so when a workout was started elsewhere just before, and stay', async () => {
    await legs()
    const user = userEvent.setup()
    renderToday()
    const control = await button('Start Legs')
    // In progress by the time of the tap, though this screen doesn't show it yet.
    const start = repo.startRoutine
    vi.spyOn(repo, 'startRoutine').mockImplementationOnce(async (id) => {
      await repo.startWorkout()
      return start(id)
    })

    await user.click(control)

    expect(await screen.findByRole('alert')).toHaveTextContent(
      "A workout was already in progress, so Legs wasn't started.",
    )
    expect(await screen.findByRole('link', { name: 'Resume workout' })).toBeInTheDocument()
    expect(screen.queryByText(/^Opened workout /)).not.toBeInTheDocument()
  })
})

describe('a slow start', () => {
  it.each(['Start workout', 'Start Legs'])('by "%s" can be left behind', async (name) => {
    await repo.saveRoutine({ name: 'Legs', exerciseIds: [await exerciseId('Squat')] })
    let finish!: (id: number) => void
    const slow = new Promise<number>((resolve) => (finish = resolve))
    vi.spyOn(repo, 'startWorkout').mockReturnValue(slow)
    vi.spyOn(repo, 'startRoutine').mockReturnValue(slow)
    const user = userEvent.setup()
    renderToday()

    await user.click(await screen.findByRole('button', { name }))
    for (const start of ['Start workout', 'Start Legs']) {
      expect(screen.getByRole('button', { name: start })).toBeDisabled()
    }
    await user.click(screen.getByRole('link', { name: 'New routine' }))
    await act(async () => finish(7))

    expect(screen.getByText('Editing routine new')).toBeInTheDocument()
  })

  it('that fails gives the button and the focus back', async () => {
    let fail!: (error: Error) => void
    vi.spyOn(repo, 'startWorkout').mockReturnValue(new Promise((_, reject) => (fail = reject)))
    const user = userEvent.setup()
    renderToday()
    const control = await screen.findByRole('button', { name: 'Start workout' })
    await user.click(control)

    await act(async () => fail(new Error('full')))

    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't start a workout.")
    expect(control).toBeEnabled()
    expect(control).toHaveFocus()
  })
})
