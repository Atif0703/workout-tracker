import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { RestTimer } from './RestTimer.tsx'

const START = 1_000_000

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(START)
})
afterEach(() => {
  vi.useRealTimers()
})

const timer = () => screen.getByRole('timer')
const tick = (ms: number) => act(() => void vi.advanceTimersByTime(ms))

describe('RestTimer', () => {
  it('shows nothing before a set is confirmed', () => {
    render(<RestTimer startedAt={null} seconds={90} />)

    expect(screen.queryByRole('timer')).not.toBeInTheDocument()
  })

  it('counts down, then says the rest is over until dismissed', () => {
    render(<RestTimer startedAt={START} seconds={90} />)
    expect(timer()).toHaveTextContent('1:30')

    tick(1000)
    expect(timer()).toHaveTextContent('1:29')

    tick(89_000)
    expect(timer()).toHaveTextContent('Rest over')

    tick(600_000)
    expect(timer()).toHaveTextContent('Rest over')

    fireEvent.click(screen.getByRole('button', { name: 'Dismiss rest timer' }))
    expect(screen.queryByRole('timer')).not.toBeInTheDocument()
  })

  it('catches up from the timestamp when the page becomes visible again', () => {
    render(<RestTimer startedAt={START} seconds={90} />)

    // The clock moves on while the phone is locked, without any timer firing.
    vi.setSystemTime(START + 60_000)
    act(() => void document.dispatchEvent(new Event('visibilitychange')))

    expect(timer()).toHaveTextContent('0:30')
  })

  it('restarts for a new start time, even after being dismissed', () => {
    const { rerender } = render(<RestTimer startedAt={START} seconds={90} />)
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss rest timer' }))

    vi.setSystemTime(START + 200_000)
    rerender(<RestTimer startedAt={START + 200_000} seconds={90} />)

    expect(timer()).toHaveTextContent('1:30')
  })
})
