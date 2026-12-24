import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AppProviders } from '../components/AppProviders.tsx'
import * as repo from '../db/repo.ts'
import { getRestStart, startRest } from '../lib/restTimers.ts'
import { exerciseId, finishedWorkout, resetDatabase } from '../test/data.ts'
import { readDialog } from '../test/dialog.ts'
import { pause } from '../test/tap.ts'
import { ExerciseDetail } from './ExerciseDetail.tsx'
import { Exercises } from './Exercises.tsx'
import { Workout } from './Workout.tsx'

const START = 1_000_000

beforeEach(async () => {
  await resetDatabase()
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(START)
})
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

function renderAt(path: string) {
  render(
    <MemoryRouter initialEntries={[path]}>
      <AppProviders>
        <Routes>
          <Route path="/" element={<p>Today screen</p>} />
          <Route path="/workout/:id" element={<Workout />} />
          <Route path="/exercises" element={<Exercises />} />
          <Route path="/exercises/:id" element={<ExerciseDetail />} />
        </Routes>
      </AppProviders>
    </MemoryRouter>,
  )
  return userEvent.setup()
}

/** An unfinished workout with one Squat set, ready to confirm. */
async function squatWorkout() {
  const id = await repo.startWorkout()
  const setId = await repo.addSet(id, await exerciseId('Squat'))
  await repo.updateSet(setId, { weightKg: 100, reps: 5 })
  return id
}

const findButton = (name: string) => screen.findByRole('button', { name })
const timer = () => screen.queryByRole('timer')
const heading = (name: string) => screen.findByRole('heading', { level: 1, name })

/** Confirms the set, then taps the exercise heading. */
async function restThenLeave() {
  const id = await squatWorkout()
  const user = renderAt(`/workout/${id}`)
  await user.click(await findButton('Confirm set 1'))
  expect(await screen.findByRole('timer')).toHaveTextContent('1:30')
  return {
    id,
    user,
    leave: async () => {
      await user.click(screen.getByRole('link', { name: 'Squat' }))
      await heading('Squat')
    },
    comeBack: async () => {
      await user.click(await findButton('Back'))
      await findButton('Add exercise')
    },
  }
}

describe('the rest timer across screens', () => {
  it('resumes with the time that is left', async () => {
    const { leave, comeBack } = await restThenLeave()

    await leave()
    expect(timer()).not.toBeInTheDocument()
    vi.setSystemTime(START + 30_000)
    await comeBack()

    expect(timer()).toHaveTextContent('1:00')
  })

  it('says the rest is over if it ran out meanwhile', async () => {
    const { leave, comeBack } = await restThenLeave()

    await leave()
    vi.setSystemTime(START + 200_000)
    await comeBack()

    expect(timer()).toHaveTextContent('Rest over')
  })

  it('stays dismissed', async () => {
    const { user, leave, comeBack } = await restThenLeave()
    await user.click(screen.getByRole('button', { name: 'Dismiss rest timer' }))
    expect(timer()).not.toBeInTheDocument()

    await leave()
    await comeBack()

    expect(timer()).not.toBeInTheDocument()
  })

  it('is cleared by finishing the workout', async () => {
    const { id, user } = await restThenLeave()

    await user.click(screen.getByRole('button', { name: 'Finish workout' }))

    await screen.findByText('Today screen')
    expect(getRestStart(id)).toBeNull()
  })

  it('is cleared by discarding the workout', async () => {
    const { id, user } = await restThenLeave()
    await pause()
    await user.click(await findButton('Undo set 1'))
    await findButton('Confirm set 1')

    await user.click(screen.getByRole('button', { name: 'Finish workout' }))
    await readDialog()
    await user.click(screen.getByRole('button', { name: 'Discard workout' }))

    await screen.findByText('Today screen')
    expect(await repo.getWorkout(id)).toBeUndefined()
    expect(getRestStart(id)).toBeNull()
  })

  it('never shows for another workout', async () => {
    const id = await squatWorkout()
    act(() => startRest(id + 1, START))

    renderAt(`/workout/${id}`)
    await findButton('Add exercise')

    expect(timer()).not.toBeInTheDocument()
  })

  it('never shows for a finished workout', async () => {
    const id = await finishedWorkout([['Squat', 100, 5]])
    startRest(id, START)

    renderAt(`/workout/${id}`)
    await findButton('Add exercise')

    expect(timer()).not.toBeInTheDocument()
  })
})

describe('Back on an exercise page', () => {
  it('returns to the workout it was opened from', async () => {
    const id = await squatWorkout()
    const user = renderAt(`/workout/${id}`)
    await user.click(await screen.findByRole('link', { name: 'Squat' }))
    await heading('Squat')

    await user.click(screen.getByRole('button', { name: 'Back' }))

    // Not the heading alone: the loading screen's is replaced once the data arrives.
    expect(await findButton('Add exercise')).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 1, name: 'Workout' })).toBeInTheDocument()
  })

  it('returns to the Exercises list it was opened from', async () => {
    const user = renderAt('/exercises')
    await user.click(await screen.findByRole('link', { name: 'Squat' }))
    await heading('Squat')

    await user.click(screen.getByRole('button', { name: 'Back' }))

    expect(await heading('Exercises')).toBeInTheDocument()
  })

  it.each([
    ['a direct open', async () => `/exercises/${await exerciseId('Squat')}`, 'Squat'],
    ['an unknown exercise', async () => '/exercises/9999', 'Exercise'],
  ])('goes to Exercises after %s', async (_, path, title) => {
    const user = renderAt(await path())
    await heading(title)

    await user.click(screen.getByRole('button', { name: 'Back' }))

    expect(await heading('Exercises')).toBeInTheDocument()
  })
})

describe('the focus', () => {
  it('goes to the heading of the next screen when what had it is gone', async () => {
    const user = renderAt('/exercises')

    await user.click(await screen.findByRole('link', { name: 'Squat' }))

    expect(await heading('Squat')).toHaveFocus()
  })
})

describe('the scroll position of a workout', () => {
  beforeEach(() => {
    // jsdom does not scroll.
    vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
  })
  afterEach(() => {
    Reflect.deleteProperty(window, 'scrollY')
  })

  const scrolledTo = (y: number) =>
    Object.defineProperty(window, 'scrollY', { configurable: true, value: y })

  it('is restored, once the sets are back, after visiting an exercise', async () => {
    const id = await squatWorkout()
    const user = renderAt(`/workout/${id}`)
    const link = await screen.findByRole('link', { name: 'Squat' })
    scrolledTo(640)
    await user.click(link)
    await heading('Squat')
    scrolledTo(0)
    let setsShown = false
    vi.mocked(window.scrollTo).mockImplementation(() => {
      setsShown = screen.queryByRole('button', { name: 'Add set' }) !== null
    })

    await user.click(screen.getByRole('button', { name: 'Back' }))
    await findButton('Add exercise')

    expect(window.scrollTo).toHaveBeenCalledExactlyOnceWith(0, 640)
    expect(setsShown).toBe(true)
  })

  it('is left alone on a fresh visit', async () => {
    const id = await squatWorkout()

    renderAt(`/workout/${id}`)
    await findButton('Add exercise')

    expect(window.scrollTo).not.toHaveBeenCalled()
  })
})
