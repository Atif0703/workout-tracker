import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import App from './App.tsx'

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
