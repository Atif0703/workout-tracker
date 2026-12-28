import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AppProviders } from '../components/AppProviders.tsx'
import { db } from '../db/db.ts'
import * as repo from '../db/repo.ts'
import { exerciseId, resetDatabase } from '../test/data.ts'
import { pause } from '../test/tap.ts'
import { Workout } from './Workout.tsx'

const at = (day: number, hour = 9, month = 11, year = 2026) =>
  new Date(year, month, day, hour).getTime()
const show = (time: number, options: Intl.DateTimeFormatOptions = {}) =>
  new Date(time).toLocaleDateString(undefined, { day: 'numeric', month: 'short', ...options })

beforeEach(async () => {
  await resetDatabase()
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(at(24))
})
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

type Sets = [weightKg: number, reps: number, done?: boolean][]

/** A workout of the exercise. In progress if `finished` is false. */
async function workout(startedAt: number, sets: Sets, { name = 'Squat', finished = true } = {}) {
  const workoutId = await db.workouts.add({
    startedAt,
    finishedAt: finished ? startedAt + 3_600_000 : null,
  })
  const id = await exerciseId(name)
  await db.sets.bulkAdd(
    sets.map(([weightKg, reps, done = true], index) => ({
      workoutId,
      exerciseId: id,
      weightKg,
      reps,
      order: index + 1,
      done,
    })),
  )
  return workoutId
}
const active = (sets: Sets) => workout(at(24, 8), sets, { finished: false })

function renderWorkout(id: number) {
  const view = render(
    <MemoryRouter initialEntries={[`/workout/${id}`]}>
      <AppProviders>
        <Routes>
          <Route path="/workout/:id" element={<Workout />} />
        </Routes>
      </AppProviders>
    </MemoryRouter>,
  )
  return { ...view, user: userEvent.setup() }
}

const findCard = (name = 'Squat') => screen.findByRole('region', { name })
const items = async () => within(await findCard()).getAllByRole('listitem')
const reps = (set = 1) => screen.getByRole('textbox', { name: `Set ${set} reps` })
const weight = (set = 1) => screen.getByRole('textbox', { name: `Set ${set} weight (kg)` })

describe('last time', () => {
  it('is shown under the exercise, summed up', async () => {
    await workout(at(19), [[100, 5], [100, 5], [100, 5]])
    renderWorkout(await active([[100, 5, false]]))

    expect(await findCard()).toHaveTextContent(`Last time, ${show(at(19))}: 3 × 5 @ 100 kg`)
  })

  it('lists sets that differ, in the chosen unit, with the year if it is another', async () => {
    const before = at(19, 9, 10, 2025)
    await workout(before, [[100, 5], [102.5, 3]])
    await repo.setUnit('lb')
    renderWorkout(await active([[100, 5, false]]))

    expect(await findCard()).toHaveTextContent(
      `Last time, ${show(before, { year: 'numeric' })}: 220.5 lb × 5, 226 lb × 3`,
    )
  })

  it('has the time when it was earlier on the same day', async () => {
    await workout(at(24, 6), [[100, 5]])
    renderWorkout(await active([[100, 5, false]]))

    expect(await findCard()).toHaveTextContent(/Last time, .*6:00.*: 1 × 5 @ 100 kg/)
  })

  it('is not shown for a first time', async () => {
    await workout(at(19), [[60, 8]], { name: 'Bench Press' })
    renderWorkout(await active([[100, 5]]))

    const card = await findCard()
    expect(card).not.toHaveTextContent('Last time')
    expect(card).not.toHaveTextContent('last time')
  })

  it('appears for an exercise that is added', async () => {
    await workout(at(19), [[60, 8]], { name: 'Bench Press' })
    const { user } = renderWorkout(await active([[100, 5]]))

    await user.click(await screen.findByRole('button', { name: 'Add exercise' }))
    await user.click(screen.getByRole('button', { name: 'Bench Press' }))

    const card = await findCard('Bench Press')
    await waitFor(() => expect(card).toHaveTextContent(`Last time, ${show(at(19))}: 1 × 8 @ 60 kg`))
  })
})

describe('the difference of a set', () => {
  it('is from the set with the same number, for done sets that have one', async () => {
    await workout(at(19), [[100, 5], [100, 5], [100, 5]])
    renderWorkout(await active([[102.5, 5], [97.5, 7], [105, 5, false], [100, 5]]))

    const [first, second, third, fourth] = await items()
    expect(first).toHaveTextContent('+2.5 kg')
    expect(second).toHaveTextContent('−2.5 kg, +2 reps')
    expect(third).not.toHaveTextContent('kg')
    expect(fourth).not.toHaveTextContent('last time')
  })

  it('appears when a set is confirmed, and goes when that is undone', async () => {
    await workout(at(19), [[100, 5]])
    const { user } = renderWorkout(await active([[100, 5, false]]))
    const [item] = await items()
    expect(item).not.toHaveTextContent('Same as last time')

    await user.click(screen.getByRole('button', { name: 'Confirm set 1' }))
    await waitFor(() => expect(item).toHaveTextContent('Same as last time'))
    // Otherwise it is a double tap.
    await pause()
    await user.click(screen.getByRole('button', { name: 'Undo set 1' }))
    await waitFor(() => expect(item).not.toHaveTextContent('Same as last time'))
  })

  it('has each gain in lime, and the rest in one color', async () => {
    await workout(at(19), [[100, 5], [100, 5], [100, 5], [0, 10], [100, 5]])
    renderWorkout(await active([[102.5, 4], [97.5, 7], [100, 8], [0, 14], [100, 5]]))

    await findCard()
    for (const gain of ['+2.5 kg', '+2 reps', '+3 reps', '+4 reps']) {
      expect(screen.getByText(gain)).toHaveClass('text-primary')
    }
    for (const other of ['−1 rep', '−2.5 kg', 'Same as last time']) {
      expect(screen.getByText(other).closest('.text-primary, [class*=danger]')).toBeNull()
    }
    const [first, second] = await items()
    expect(first).toHaveTextContent('+2.5 kg, −1 rep')
    expect(second).toHaveTextContent('−2.5 kg, +2 reps')
  })

  it('follows what is typed, keeps its line, and is not announced', async () => {
    await workout(at(19), [[100, 5]])
    const { user } = renderWorkout(await active([[100, 5]]))
    const [item] = await items()
    const line = within(item).getByText('Same as last time')

    await user.type(weight(), '110')
    await waitFor(() => expect(line).toHaveTextContent('+10 kg'))
    // An empty field puts the stored number back, so there is still something to compare.
    await user.clear(weight())
    await waitFor(() => expect(line).toHaveTextContent('Same as last time'))

    expect(line).toBeInTheDocument()
    expect(line.closest('[aria-live], [role=status], [role=alert]')).toBeNull()
    for (const field of [weight(), reps()]) expect(field).not.toHaveAttribute('aria-describedby')
  })
})

describe('editing an old workout', () => {
  it('compares it with the one before, not itself or a later one', async () => {
    await workout(at(10), [[90, 5]])
    const old = await workout(at(15), [[95, 5]])
    await workout(at(19), [[100, 5]])
    renderWorkout(old)

    const card = await findCard()
    expect(card).toHaveTextContent(`Last time, ${show(at(10))}: 1 × 5 @ 90 kg`)
    expect(card).toHaveTextContent('+5 kg')
  })
})

describe('reading the history', () => {
  it('is not done again for typing, confirming or adding a set', async () => {
    await workout(at(19), [[100, 5]])
    const id = await active([[100, 5, false]])
    const read = vi.spyOn(repo, 'getLastSessions')
    const { user } = renderWorkout(id)
    await findCard()

    await user.type(weight(), '112.5')
    await user.click(screen.getByRole('button', { name: 'Confirm set 1' }))
    await screen.findByText('+12.5 kg')
    await user.click(screen.getByRole('button', { name: 'Add set' }))
    await screen.findByRole('textbox', { name: 'Set 2 reps' })

    expect(read).toHaveBeenCalledTimes(1)
  })

  it('is not done again for typing with a long history that lacks the exercise', async () => {
    for (let hour = 0; hour < 60; hour++) {
      await workout(at(10, hour), [[60, 8]], { name: 'Bench Press' })
    }
    const id = await active([[100, 5]])
    const read = vi.spyOn(repo, 'getLastSessions')
    const { user } = renderWorkout(id)
    await findCard()

    await user.type(weight(), '112.5')
    await waitFor(async () => expect((await repo.getWorkoutSets(id))[0].weightKg).toBe(112.5))

    expect(read).toHaveBeenCalledTimes(1)
  })

  it('is done again when the earlier workout changes', async () => {
    const before = await workout(at(19), [[100, 5]])
    renderWorkout(await active([[100, 5]]))
    const card = await findCard()

    const [set] = await repo.getWorkoutSets(before)
    await repo.updateSet(set.id, { weightKg: 95 })

    await waitFor(() => expect(card).toHaveTextContent('1 × 5 @ 95 kg'))
    expect(card).toHaveTextContent('+5 kg')
  })
})

describe('the note on the workout screen', () => {
  const withNote = async (note: string) => {
    await repo.setExerciseNote(await exerciseId('Squat'), note)
    return renderWorkout(await active([[100, 5]]))
  }

  it('is shown as text, with its line breaks', async () => {
    await withNote('Seat 4\n<b>Slow</b>')

    const note = await screen.findByText(/Seat 4/)
    expect(note.textContent).toBe('Seat 4\n<b>Slow</b>')
    expect(note).toHaveClass('whitespace-pre-wrap')
    expect(await findCard()).toContainElement(note)
    expect(screen.queryByRole('button', { name: 'Show more' })).not.toBeInTheDocument()
  })

  it.each([
    ['many lines', 'a\nb\nc\nd'],
    ['a long text', 'Seat 4. '.repeat(40)],
  ])('is cut short with %s, until asked for', async (_, text) => {
    const { user } = await withNote(text)

    const more = await screen.findByRole('button', { name: 'Show more' })
    const note = document.getElementById(more.getAttribute('aria-controls')!)!
    expect(note).toHaveClass('line-clamp-3')
    expect(more).toHaveAttribute('aria-expanded', 'false')

    await user.click(more)
    expect(note).not.toHaveClass('line-clamp-3')
    const less = screen.getByRole('button', { name: 'Show less' })
    expect(less).toHaveAttribute('aria-expanded', 'true')
  })
})
