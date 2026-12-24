import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useParams } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as repo from '../db/repo.ts'
import { finishedWorkout, resetDatabase } from '../test/data.ts'
import { Today } from './Today.tsx'

beforeEach(resetDatabase)
afterEach(() => {
  vi.restoreAllMocks()
})

function WorkoutStub() {
  return <p>Opened workout {useParams().id}</p>
}

function renderToday() {
  render(
    <MemoryRouter>
      <Routes>
        <Route path="/" element={<Today />} />
        <Route path="/workout/:id" element={<WorkoutStub />} />
      </Routes>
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
