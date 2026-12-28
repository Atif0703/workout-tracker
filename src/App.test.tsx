import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App.tsx'
import { db } from './db/db.ts'
import * as repo from './db/repo.ts'
import * as reload from './lib/reload.ts'
import { resetDatabase } from './test/data.ts'
import { readDialog } from './test/dialog.ts'

describe('App', () => {
  beforeEach(() => {
    window.location.hash = ''
  })

  it('renders the bottom navigation links', () => {
    render(<App />)

    for (const name of ['Today', 'History', 'Exercises', 'Settings']) {
      expect(screen.getByRole('link', { name })).toBeInTheDocument()
    }
  })

  it.each([
    ['#/', 'Today'],
    ['#/workout/1', 'Workout'],
    ['#/history', 'History'],
    ['#/exercises', 'Exercises'],
    ['#/exercises/1', 'Exercise'],
    ['#/settings', 'Settings'],
    ['#/routines/new', 'New routine'],
    ['#/routines/1', 'Edit routine'],
  ])('shows the screen for %s', (hash, heading) => {
    window.location.hash = hash

    render(<App />)

    expect(screen.getByRole('heading', { level: 1, name: heading })).toBeInTheDocument()
  })

  it('switches screen and marks the current link when a nav link is tapped', async () => {
    const user = userEvent.setup()
    render(<App />)

    await user.click(screen.getByRole('link', { name: 'History' }))

    expect(screen.getByRole('heading', { level: 1, name: 'History' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'History' })).toHaveAttribute('aria-current', 'page')
    expect(screen.getByRole('link', { name: 'Today' })).not.toHaveAttribute('aria-current')
  })
})

describe('an unsaved routine', () => {
  beforeEach(resetDatabase)

  it("is not lost by the browser's back without a question", async () => {
    window.location.hash = '#/'
    const user = userEvent.setup()
    render(<App />)
    await user.click(await screen.findByRole('link', { name: 'New routine' }))
    await user.type(await screen.findByRole('textbox', { name: 'Routine name' }), 'Legs')

    window.history.back()
    await readDialog()
    // The address is that of the screen again.
    await waitFor(() => expect(window.location.hash).toBe('#/routines/new'))
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.getByRole('textbox', { name: 'Routine name' })).toHaveValue('Legs')

    window.history.back()
    await readDialog()
    await user.click(screen.getByRole('button', { name: 'Leave' }))

    expect(await screen.findByRole('heading', { level: 1, name: 'Today' })).toBeInTheDocument()
    expect(window.location.hash).toBe('#/')
  })
})

describe('when something goes wrong', () => {
  beforeEach(async () => {
    await resetDatabase()
    window.location.hash = ''
    // React reports what the app has caught.
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })
  afterEach(() => {
    vi.restoreAllMocks()
  })

  const link = (name: string) => screen.getByRole('link', { name })

  /** What a browser gives for a database file it can't read. */
  const unreadable = () => new DOMException('Internal error', 'UnknownError')

  it('says so when a read fails, keeping the nav bar, and reloads on request', async () => {
    vi.spyOn(repo, 'listFinishedWorkouts').mockRejectedValue(unreadable())
    const reloadPage = vi.spyOn(reload, 'reloadPage').mockImplementation(() => {})
    const user = userEvent.setup()
    render(<App />)

    expect(await screen.findByRole('alert')).toHaveTextContent(
      "Couldn't read your workouts. Your data is still on this device.",
    )
    await waitFor(() => expect(screen.getByRole('heading', { level: 1 })).toHaveFocus())
    for (const name of ['Today', 'History', 'Exercises', 'Settings']) {
      expect(link(name)).toBeInTheDocument()
    }
    await user.click(screen.getByRole('button', { name: 'Reload' }))
    expect(reloadPage).toHaveBeenCalledOnce()
  })

  it.each(['History', 'Today'])('recovers on going to %s', async (name) => {
    vi.spyOn(repo, 'listFinishedWorkouts').mockRejectedValueOnce(unreadable())
    const user = userEvent.setup()
    render(<App />)
    await screen.findByRole('alert')

    await user.click(link(name))

    expect(await screen.findByText('No finished workouts yet.')).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 1, name })).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('does not vouch for the data when the database cannot be opened, until it can', async () => {
    db.close()
    const open = vi.spyOn(indexedDB, 'open').mockImplementation(() => {
      throw new DOMException('denied', 'InvalidStateError')
    })
    const user = userEvent.setup()
    render(<App />)

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent("Couldn't read your workouts.")
    expect(alert).not.toHaveTextContent('still on this device')
    expect(screen.getByRole('button', { name: 'Reload' })).toBeInTheDocument()

    open.mockRestore()
    await user.click(link('History'))
    expect(await screen.findByText('No finished workouts yet.')).toBeInTheDocument()
  })

  it('says so when opening it fails, whatever becomes of the reads', async () => {
    db.close()
    vi.spyOn(indexedDB, 'open').mockImplementation(() => {
      throw new DOMException('denied', 'InvalidStateError')
    })
    const never = new Promise<never>(() => {})
    vi.spyOn(repo, 'getActiveWorkout').mockReturnValue(never)
    vi.spyOn(repo, 'listFinishedWorkouts').mockReturnValue(never)
    vi.spyOn(repo, 'listExercises').mockReturnValue(never)

    render(<App />)

    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't read your workouts.")
  })

  it('opens a database that was closed', async () => {
    db.close()

    render(<App />)

    expect(await screen.findByText('No finished workouts yet.')).toBeInTheDocument()
  })

  it('shows a read that fails because the database has closed', async () => {
    vi.spyOn(repo, 'listFinishedWorkouts').mockImplementation(async () => {
      db.close()
      return db.workouts.toArray()
    })

    render(<App />)

    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't read your workouts.")
  })

  it('says to close the app elsewhere while that holds up an upgrade, then carries on', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    await db.delete()
    // Version 1, in a page that does not answer, such as a frozen one.
    const held = await new Promise<IDBDatabase>((resolve) => {
      const request = indexedDB.open('workout-tracker', 10)
      request.onupgradeneeded = () => {
        const { result } = request
        for (const name of ['exercises', 'workouts', 'sets']) {
          result.createObjectStore(name, { keyPath: 'id', autoIncrement: true })
        }
        const { transaction } = request
        transaction!.objectStore('workouts').createIndex('startedAt', 'startedAt')
        transaction!.objectStore('sets').createIndex('workoutId', 'workoutId')
        transaction!.objectStore('sets').createIndex('exerciseId', 'exerciseId')
        result.createObjectStore('settings', { keyPath: 'key' })
      }
      request.onsuccess = () => resolve(request.result)
    })
    render(<App />)

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Close the other tabs or windows of this app',
    )

    held.close()
    expect(await screen.findByText('No finished workouts yet.')).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('does not blame the database for another kind of crash', async () => {
    // A workout with a broken date fails on the screen, not in the read.
    vi.spyOn(repo, 'listFinishedWorkouts').mockResolvedValue([{ id: 1, startedAt: 1n as unknown as number, finishedAt: 2 }])

    render(<App />)

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('This screen stopped working. Reloading the app may help.')
    expect(alert).not.toHaveTextContent('workouts')
    expect(screen.getByRole('button', { name: 'Reload' })).toBeInTheDocument()
    expect(link('History')).toBeInTheDocument()
  })
})
