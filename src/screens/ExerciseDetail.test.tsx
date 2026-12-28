import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import * as repo from '../db/repo.ts'
import { stubChartSize } from '../test/chart.ts'
import { exerciseId, finishedWorkout, resetDatabase } from '../test/data.ts'
import { ExerciseDetail } from './ExerciseDetail.tsx'

// The chart is loaded when first shown, which can take a slow machine longer than a test waits.
beforeAll(() => import('../components/ProgressPlot.tsx'), 60_000)
beforeEach(async () => {
  await resetDatabase()
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 11, 24))
  stubChartSize()
})
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

function renderDetail(id: number | string) {
  return render(
    <MemoryRouter initialEntries={[`/exercises/${id}`]}>
      <Routes>
        <Route path="/exercises" element={<p>Exercises screen</p>} />
        <Route path="/exercises/:id" element={<ExerciseDetail />} />
      </Routes>
    </MemoryRouter>,
  )
}

const at = (day: number) => new Date(2026, 11, day, 9).getTime()
const label = (day: number) =>
  new Date(at(day)).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })

/** A finished workout on a day of December, with the given [weightKg, reps] of Squat. */
async function squatOn(day: number, ...sets: [number, number][]) {
  vi.setSystemTime(at(day))
  await finishedWorkout(sets.map(([weight, reps]) => ['Squat', weight, reps]))
  vi.setSystemTime(new Date(2026, 11, 24))
}

const recent = () => within(screen.getByRole('region', { name: 'Recent sessions' }))
const points = async () =>
  within(await screen.findByRole('group', { name: 'Progress chart' })).findAllByRole('button')

describe('ExerciseDetail', () => {
  it.each(['9999', 'abc', '0'])('says so and links to Exercises for the id %j', async (id) => {
    const user = userEvent.setup()
    renderDetail(id)

    expect(await screen.findByText('Exercise not found.')).toBeInTheDocument()
    await user.click(screen.getByRole('link', { name: 'Go to Exercises' }))
    expect(screen.getByText('Exercises screen')).toBeInTheDocument()
  })

  it('does not say "not found" while loading', async () => {
    renderDetail(await exerciseId('Squat'))

    expect(screen.queryByText('Exercise not found.')).not.toBeInTheDocument()
    expect(await screen.findByRole('heading', { level: 1, name: 'Squat' })).toBeInTheDocument()
  })

  it('shows "No sets logged yet" and no chart without history', async () => {
    renderDetail(await exerciseId('Squat'))

    expect(await screen.findByText('No sets logged yet')).toBeInTheDocument()
    expect(screen.queryByRole('group', { name: 'Progress chart' })).not.toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Recent sessions' })).not.toBeInTheDocument()
  })

  it('shows a single point for one session', async () => {
    await squatOn(3, [60, 8])
    renderDetail(await exerciseId('Squat'))

    await screen.findByRole('heading', { level: 1, name: 'Squat' })

    expect(await points()).toHaveLength(1)
  })

  it('orders the name, the chart and then the recent sessions', async () => {
    await squatOn(3, [60, 8])
    renderDetail(await exerciseId('Squat'))
    await screen.findByRole('region', { name: 'Recent sessions' })

    expect(screen.getAllByRole('heading').map((heading) => heading.textContent)).toEqual([
      'Squat',
      'Estimated 1RM (kg)',
      'Recent sessions',
    ])
  })

  it('lists the last 5 sessions newest first, while the chart shows all', async () => {
    for (const day of [1, 2, 3, 4, 5, 6, 7]) await squatOn(day, [60, 8], [60, 8], [60, 8])
    renderDetail(await exerciseId('Squat'))
    await screen.findByRole('region', { name: 'Recent sessions' })

    const items = recent().getAllByRole('listitem')

    expect(items.map((item) => item.textContent)).toEqual(
      [7, 6, 5, 4, 3].map((day) => `${label(day)}3 × 8 @ 60 kg`),
    )
    expect(await points()).toHaveLength(7)
  })

  it('lists mixed sets one by one', async () => {
    await squatOn(3, [60, 8], [62.5, 6])
    renderDetail(await exerciseId('Squat'))
    await screen.findByRole('region', { name: 'Recent sessions' })

    expect(recent().getByText('60 kg × 8')).toBeInTheDocument()
    expect(recent().getByText('62.5 kg × 6')).toBeInTheDocument()
  })

  it('follows the lb setting in the chart and the list', async () => {
    await squatOn(3, [60, 8])
    await repo.setUnit('lb')
    renderDetail(await exerciseId('Squat'))

    expect(await screen.findByRole('heading', { name: 'Estimated 1RM (lb)' })).toBeInTheDocument()
    expect(recent().getByText('1 × 8 @ 132.3 lb')).toBeInTheDocument()
    // 60 kg × 8 is an estimated 76 kg.
    const [point] = await points()
    expect(point).toHaveAccessibleName(`${label(3)}: 167.6 lb`)
  })

  it('charts best reps for a bodyweight exercise', async () => {
    await squatOn(3, [0, 12], [0, 12])
    renderDetail(await exerciseId('Squat'))

    expect(await screen.findByRole('heading', { name: 'Best reps' })).toBeInTheDocument()
    expect(recent().getByText('2 × 12 reps')).toBeInTheDocument()
  })
})
