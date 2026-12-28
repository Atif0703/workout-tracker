import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { stubChartSize } from '../test/chart.ts'

const { load, reload } = vi.hoisted(() => ({ load: vi.fn(), reload: vi.fn() }))
vi.mock('./loadProgressPlot.ts', () => ({ loadProgressPlot: load }))
vi.mock('../lib/reload.ts', () => ({ reloadIfReachable: reload }))

beforeEach(() => {
  // The chart keeps what it has loaded for as long as the app runs.
  vi.resetModules()
  load.mockReset()
  reload.mockReset()
  stubChartSize()
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

async function renderChart() {
  const { ProgressChart } = await import('./ProgressChart.tsx')
  const series = { metric: 'e1rm' as const, points: [{ date: new Date(2026, 11, 3).getTime(), value: 80 }] }
  return render(<ProgressChart series={series} unit="kg" />)
}

const tryAgain = () => screen.findByRole('button', { name: 'Try again' })
const failure = () => Promise.reject(new TypeError('Failed to fetch dynamically imported module'))

describe('a chart that fails to load', () => {
  it('loads on trying again', async () => {
    const real = await vi.importActual<typeof import('./loadProgressPlot.ts')>('./loadProgressPlot.ts')
    // Ahead of time, as a slow machine can take longer than a test waits.
    await real.loadProgressPlot()
    load.mockImplementationOnce(failure).mockImplementation(real.loadProgressPlot)
    await renderChart()
    expect(await screen.findByText("Couldn't load the chart.")).toBeInTheDocument()

    await userEvent.click(await tryAgain())

    expect(await screen.findByRole('group', { name: 'Progress chart' })).toBeInTheDocument()
    expect(screen.queryByText("Couldn't load the chart.")).not.toBeInTheDocument()
    expect(reload).not.toHaveBeenCalled()
  }, 60_000)

  // Safari remembers a failed import until the page is loaded again.
  it('reloads the page if trying again fails too', async () => {
    load.mockImplementation(failure)
    await renderChart()
    const button = await tryAgain()
    expect(reload).not.toHaveBeenCalled()

    await userEvent.click(button)

    expect(await tryAgain()).toBeInTheDocument()
    expect(load).toHaveBeenCalledTimes(2)
    expect(reload).toHaveBeenCalledOnce()
  })
})
