import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useEffect } from 'react'
import { MemoryRouter, Route, Routes, useLocation, useNavigationType } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AppProviders } from '../components/AppProviders.tsx'
import { NavBar } from '../components/NavBar.tsx'
import { db } from '../db/db.ts'
import { exerciseId, resetDatabase } from '../test/data.ts'
import { readDialog } from '../test/dialog.ts'
import { pause } from '../test/tap.ts'
import { History } from './History.tsx'
import { Workout } from './Workout.tsx'

const TZ = process.env.TZ
const at = (year: number, month: number, day: number, hour = 9, minute = 0) =>
  new Date(year, month, day, hour, minute).getTime()

beforeEach(async () => {
  await resetDatabase()
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(at(2027, 0, 5))
})
afterEach(() => {
  process.env.TZ = TZ
  vi.useRealTimers()
  vi.restoreAllMocks()
})

async function workout(startedAt: number, finishedAt: number | null = startedAt + 1000) {
  const workoutId = await db.workouts.add({ startedAt, finishedAt })
  const squat = await exerciseId('Squat')
  await db.sets.add({ workoutId, exerciseId: squat, weightKg: 100, reps: 5, order: 1, done: true })
  return workoutId
}

let address: string
let visits: number

/** Keeps the address, and the number of entries that the history has. */
function Address() {
  const { pathname, search, key } = useLocation()
  const type = useNavigationType()
  useEffect(() => {
    address = pathname + search
    if (type === 'PUSH') visits += 1
  }, [pathname, search, key, type])
  return null
}

function renderHistory() {
  visits = 1
  render(
    <MemoryRouter initialEntries={['/history']}>
      <AppProviders>
        <Address />
        <Routes>
          <Route path="/history" element={<History />} />
          <Route path="/workout/:id" element={<Workout />} />
        </Routes>
        <NavBar />
      </AppProviders>
    </MemoryRouter>,
  )
  return userEvent.setup()
}

const monthName = (year: number, month: number) =>
  new Date(year, month, 15).toLocaleDateString(undefined, { month: 'long', year: 'numeric' })
const dayName = (year: number, month: number, day: number) =>
  new Date(year, month, day, 12).toLocaleDateString(undefined, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })
const findCalendar = (year: number, month: number) =>
  screen.findByRole('table', { name: monthName(year, month) })
const button = (name: string | RegExp) => screen.getByRole('button', { name })
const day = (year: number, month: number, date: number, count = 1) =>
  button(`${dayName(year, month, date)}, ${count} ${count === 1 ? 'workout' : 'workouts'}`)
const rows = () => within(screen.getByRole('list')).getAllByRole('listitem')

describe('the calendar', () => {
  it('is not there without a finished workout', async () => {
    await workout(at(2027, 0, 4), null)
    renderHistory()

    await screen.findByText('No finished workouts yet.')
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
  })

  it('opens on this month, with today and the days of workouts marked', async () => {
    await workout(at(2027, 0, 4, 8))
    await workout(at(2027, 0, 4, 18))
    await workout(at(2027, 0, 5, 7))
    renderHistory()

    const calendar = within(await findCalendar(2027, 0))
    expect(calendar.getAllByRole('columnheader')).toHaveLength(7)
    expect(calendar.getAllByRole('button')).toEqual([day(2027, 0, 4, 2), day(2027, 0, 5)])
    expect(day(2027, 0, 5)).toHaveAttribute('aria-current', 'date')
    expect(day(2027, 0, 4, 2)).not.toHaveAttribute('aria-current')
  })

  it('goes back over the new year to the month of the first workout, and no further', async () => {
    await workout(at(2026, 10, 30))
    const user = renderHistory()
    await findCalendar(2027, 0)
    expect(button('Next month')).toBeDisabled()

    await user.click(button('Previous month'))
    await findCalendar(2026, 11)
    expect(button('Next month')).toBeEnabled()
    await user.click(button('Previous month'))
    await findCalendar(2026, 10)

    expect(button('Previous month')).toBeDisabled()
    // The button that had the focus can't keep it.
    expect(button('Next month')).toHaveFocus()
    await pause()
    await user.click(button('Next month'))
    await user.click(button('Next month'))
    await findCalendar(2027, 0)
    expect(button('Next month')).toBeDisabled()
  })

  it.each([
    ['America/New_York', 2026, 2, 8],
    ['America/New_York', 2026, 10, 1],
    ['America/Santiago', 2026, 8, 6],
    ['Europe/London', 2026, 9, 25],
  ])('marks the local day that a workout started, as clocks change in %s', async (zone, year, month, date) => {
    process.env.TZ = zone
    vi.setSystemTime(at(year, month, date + 1, 12))
    await workout(at(year, month, date - 1, 23, 59))
    await workout(at(year, month, date, 1, 0))
    // Finished on the day after.
    await workout(at(year, month, date, 23, 30), at(year, month, date + 1, 1))
    renderHistory()

    await screen.findAllByRole('table')
    if (date > 1) day(year, month, date - 1)
    expect(day(year, month, date, 2)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: new RegExp(dayName(year, month, date + 1)) })).toBeNull()
  })
})

describe('choosing a day', () => {
  async function chosen() {
    await workout(at(2027, 0, 2))
    const id = await workout(at(2027, 0, 4, 8))
    await workout(at(2027, 0, 4, 18))
    const user = renderHistory()
    await findCalendar(2027, 0)
    expect(rows()).toHaveLength(3)
    await user.click(day(2027, 0, 4, 2))
    await waitFor(() => expect(rows()).toHaveLength(2))
    expect(day(2027, 0, 4, 2)).toHaveAttribute('aria-pressed', 'true')
    expect(day(2027, 0, 2)).toHaveAttribute('aria-pressed', 'false')
    return { user, id }
  }

  it('shows only its workouts, and "Show all" the rest again', async () => {
    const { user } = await chosen()

    await user.click(button('Show all'))

    await waitFor(() => expect(rows()).toHaveLength(3))
    expect(screen.queryByRole('button', { name: 'Show all' })).not.toBeInTheDocument()
    expect(day(2027, 0, 4, 2)).toHaveAttribute('aria-pressed', 'false')
    expect(screen.getByRole('heading', { level: 1 })).toHaveFocus()
  })

  it('returns to all by tapping it again, but not by a double tap', async () => {
    const { user } = await chosen()
    await pause()

    await user.click(day(2027, 0, 4, 2))
    await waitFor(() => expect(rows()).toHaveLength(3))
    await pause()
    await user.dblClick(day(2027, 0, 4, 2))

    await waitFor(() => expect(rows()).toHaveLength(2))
    await pause()
    expect(rows()).toHaveLength(2)
  })

  it('survives opening a workout and coming back', async () => {
    const { user } = await chosen()

    await user.click(within(rows()[1]).getByRole('link'))
    await screen.findByRole('button', { name: 'Add exercise' })
    await user.click(button('Back'))

    await findCalendar(2027, 0)
    expect(rows()).toHaveLength(2)
    expect(day(2027, 0, 4, 2)).toHaveAttribute('aria-pressed', 'true')
  })

  it('comes back to the month of the day', async () => {
    await workout(at(2026, 10, 30))
    const user = renderHistory()
    await findCalendar(2027, 0)
    await user.click(button('Previous month'))
    await user.click(button('Previous month'))
    await user.click(day(2026, 10, 30))
    await screen.findByRole('button', { name: 'Show all' })

    await user.click(within(rows()[0]).getByRole('link'))
    await screen.findByRole('button', { name: 'Add exercise' })
    await user.click(button('Back'))

    expect(await findCalendar(2026, 10)).toBeInTheDocument()
    expect(day(2026, 10, 30)).toHaveAttribute('aria-pressed', 'true')
  })

  it('is over when History is chosen in the bar', async () => {
    const { user } = await chosen()

    await user.click(screen.getByRole('link', { name: 'History' }))

    await waitFor(() => expect(rows()).toHaveLength(3))
  })

  it('returns to all when the last workout of the day is deleted', async () => {
    await workout(at(2027, 0, 2))
    await workout(at(2027, 0, 4))
    const user = renderHistory()
    await findCalendar(2027, 0)
    await user.click(day(2027, 0, 4))
    await waitFor(() => expect(rows()).toHaveLength(1))

    await user.click(button(/^Delete workout of /))
    await readDialog()
    await user.click(button('Delete workout'))

    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'Show all' })).not.toBeInTheDocument(),
    )
    expect(rows()).toHaveLength(1)
    expect(within(await findCalendar(2027, 0)).getAllByRole('button')).toEqual([day(2027, 0, 2)])
    await waitFor(() => expect(address).toBe('/history'))
    expect(visits).toBe(1)
  })

  it('returns to all when that workout is deleted on its own screen', async () => {
    await workout(at(2027, 0, 2))
    await workout(at(2027, 0, 4))
    const user = renderHistory()
    await findCalendar(2027, 0)
    await user.click(day(2027, 0, 4))
    await waitFor(() => expect(rows()).toHaveLength(1))
    await user.click(within(rows()[0]).getByRole('link'))

    await user.click(await screen.findByRole('button', { name: 'Delete set 1' }))
    await readDialog()
    await user.click(button('Delete workout'))

    await findCalendar(2027, 0)
    expect(rows()).toHaveLength(1)
    expect(screen.queryByRole('button', { name: 'Show all' })).not.toBeInTheDocument()
    await waitFor(() => expect(address).toBe('/history'))
    // Only the workout was added to it.
    expect(visits).toBe(2)
  })
})
