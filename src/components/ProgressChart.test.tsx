import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { stubChartSize } from '../test/chart.ts'
import { ProgressChart } from './ProgressChart.tsx'

// It is loaded when first shown, which can take a slow machine longer than a test waits.
beforeAll(() => import('./ProgressPlot.tsx'), 60_000)
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 11, 24))
  stubChartSize()
})
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

type Props = Parameters<typeof ProgressChart>[0]

const at = (month: number, day: number, year = 2026) => new Date(year, month, day, 9).getTime()
const label = (time: number) =>
  new Date(time).toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'short',
    year: new Date(time).getFullYear() === 2026 ? undefined : 'numeric',
  })

function renderChart(points: [number, number][], options: Partial<Props['series']> = {}, unit: Props['unit'] = 'kg') {
  const series = {
    metric: 'e1rm' as const,
    points: points.map(([date, value]) => ({ date, value })),
    ...options,
  }
  return render(<ProgressChart series={series} unit={unit} />)
}

/** The drawn points, once the chart has loaded. */
const findPoints = async () =>
  within(await screen.findByRole('group', { name: 'Progress chart' })).findAllByRole('button')
const circle = (point: HTMLElement) => point.querySelector('circle.chart-dot')!
const x = (point: HTMLElement) => Number(circle(point).getAttribute('cx'))
const y = (point: HTMLElement) => Number(circle(point).getAttribute('cy'))

describe('ProgressChart', () => {
  it('says there is nothing yet, and draws no chart, without points', () => {
    const { container } = renderChart([])

    expect(screen.getByText('No sets logged yet')).toBeInTheDocument()
    expect(screen.queryByRole('group')).not.toBeInTheDocument()
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
    expect(container.querySelector('svg')).toBeNull()
  })

  it.each([
    [1, '1 session without weight is not shown here.'],
    [2, '2 sessions without weight are not shown here.'],
  ])('says when %d without weight are left out', (leftOut, note) => {
    renderChart([[at(11, 3), 80]], { leftOut })

    expect(screen.getByText(note)).toBeInTheDocument()
  })

  it('titles an estimated 1RM chart and explains it', () => {
    renderChart([[at(11, 3), 80]])

    expect(screen.getByRole('heading', { name: 'Estimated 1RM (kg)' })).toBeInTheDocument()
    expect(
      screen.getByText('An estimate of the heaviest weight you could lift once.'),
    ).toBeInTheDocument()
    expect(screen.queryByText(/without weight/)).not.toBeInTheDocument()
  })

  it('titles a bodyweight chart "Best reps", without converting them', async () => {
    renderChart([[at(11, 3), 12]], { metric: 'reps' }, 'lb')

    expect(screen.getByRole('heading', { name: 'Best reps' })).toBeInTheDocument()
    expect(screen.queryByText(/lift once/)).not.toBeInTheDocument()
    const [point] = await findPoints()
    expect(point).toHaveAccessibleName(`${label(at(11, 3))}: 12 reps`)
  })

  it('converts to pounds, rounded to 1 decimal', async () => {
    renderChart([[at(11, 3), 76]], {}, 'lb')

    expect(screen.getByRole('heading', { name: 'Estimated 1RM (lb)' })).toBeInTheDocument()
    const [point] = await findPoints()
    expect(point).toHaveAccessibleName(`${label(at(11, 3))}: 167.6 lb`)
  })

  /** The value at a point's height, read off the value axis. */
  function plottedValue(container: HTMLElement, point: HTMLElement) {
    const [low, high] = [...container.querySelectorAll('svg text')]
      .filter((text) => /^\d+$/.test(text.textContent))
      .map((text) => ({ value: Number(text.textContent), y: Number(text.getAttribute('y')) }))
    return low.value + ((y(point) - low.y) / (high.y - low.y)) * (high.value - low.value)
  }

  it('plots pounds at their height on the axis, higher values higher', async () => {
    const { container } = renderChart(
      [
        [at(11, 1), 100],
        [at(11, 8), 110],
      ],
      {},
      'lb',
    )
    const [first, second] = await findPoints()
    await waitFor(() => expect(container.querySelector('svg')).toHaveTextContent(label(at(11, 1))))

    expect(plottedValue(container, first)).toBeCloseTo(220.5, 0)
    expect(plottedValue(container, second)).toBeCloseTo(242.5, 0)
    expect(y(second)).toBeLessThan(y(first))
  })

  it('selects the point that is tapped, even a few hours from another', async () => {
    const user = userEvent.setup()
    const morning = new Date(2026, 9, 3, 8).getTime()
    const evening = new Date(2026, 9, 3, 18).getTime()
    const others: [number, number][] = Array.from({ length: 10 }, (_, month) => [
      at(month, 1, 2026),
      80,
    ])
    const series = [...others, [morning, 80], [evening, 95]] as [number, number][]
    renderChart(series.toSorted(([a], [b]) => a - b))
    const points = await findPoints()
    const lower = points.find((point) => point.getAttribute('aria-label')!.endsWith('8:00 AM: 80 kg'))!
    const upper = points.find((point) => point.getAttribute('aria-label')!.endsWith('6:00 PM: 95 kg'))!
    expect(x(upper) - x(lower)).toBeLessThan(2)

    // A finger lands a little off centre, and on whichever hit area is on top.
    for (const [point, offset] of [
      [lower, 2],
      [upper, -2],
    ] as const) {
      await user.pointer({
        keys: '[MouseLeft]',
        target: points[points.length - 1].querySelector('circle')!,
        coords: { clientX: x(point) + offset, clientY: y(point) + offset },
      })

      expect(screen.getByRole('status')).toHaveTextContent(point.getAttribute('aria-label')!)
      expect(point).toHaveFocus()
    }
  })

  it('draws a single session as one visible point', async () => {
    renderChart([[at(11, 3), 80]])

    const points = await findPoints()

    expect(points).toHaveLength(1)
    expect(Number(circle(points[0]).getAttribute('r'))).toBeGreaterThanOrEqual(4)
    expect(x(points[0])).toBeGreaterThan(100)
    expect(x(points[0])).toBeLessThan(260)
  })

  it('spaces points by the time between them', async () => {
    renderChart([
      [at(11, 1), 80],
      [at(11, 2), 82],
      [at(11, 11), 84],
    ])

    const [first, second, third] = await findPoints()

    expect((x(second) - x(first)) / (x(third) - x(first))).toBeCloseTo(0.1, 2)
  })

  it('keeps both sessions of one day', async () => {
    const morning = new Date(2026, 11, 3, 8).getTime()
    const evening = new Date(2026, 11, 3, 18).getTime()
    renderChart([
      [morning, 80],
      [evening, 85],
    ])

    const points = await findPoints()

    expect(points).toHaveLength(2)
    expect(x(points[1])).toBeGreaterThan(x(points[0]))
    expect(points[0].getAttribute('aria-label')).not.toBe(points[1].getAttribute('aria-label'))
    expect(screen.getAllByRole('row', { hidden: true })).toHaveLength(3)
  })

  it('slims the point outlines when there are many, so the line shows through', async () => {
    renderChart(Array.from({ length: 21 }, (_, index) => [at(8, index + 1), 80 + index]))

    const [point] = await findPoints()

    expect(screen.getByRole('group', { name: 'Progress chart' })).toHaveClass('dense')
    // An outline 1px wide takes half a pixel off the radius: 8px stays visible.
    expect(circle(point).getAttribute('r')).toBe('4.5')
  })

  it('draws equal values as a level line inside the plot', async () => {
    renderChart([
      [at(11, 1), 80],
      [at(11, 8), 80],
    ])

    const [first, second] = await findPoints()

    expect(y(first)).toBe(y(second))
    expect(y(first)).toBeGreaterThan(20)
    expect(y(first)).toBeLessThan(180)
  })

  it('puts the year on the date axis only when the data spans two years', async () => {
    const { container, unmount } = renderChart([
      [at(8, 1), 80],
      [at(11, 1), 82],
    ])
    await findPoints()
    await waitFor(() => expect(container.querySelector('svg')).toHaveTextContent(label(at(8, 1))))
    expect(container.querySelector('svg')).not.toHaveTextContent('2026')
    unmount()

    const second = renderChart([
      [at(8, 1, 2025), 80],
      [at(11, 1), 82],
    ])
    await findPoints()
    await waitFor(() => expect(second.container.querySelector('svg')).toHaveTextContent('2025'))
    expect(second.container.querySelector('svg')).toHaveTextContent('2026')
  })

  it('shows the date and value of a focused point, moving with the arrow keys', async () => {
    const user = userEvent.setup()
    renderChart([
      [at(11, 1), 80],
      [at(11, 8), 85],
      [at(11, 15), 82],
    ])
    const [first, second, third] = await findPoints()
    const readout = screen.getByRole('status')
    expect(readout).toHaveTextContent('Tap a point for its date and value.')

    // One tab stop, at the latest session.
    await user.tab()
    expect(third).toHaveFocus()
    expect(readout).toHaveTextContent(`${label(at(11, 15))}: 82 kg`)

    await user.keyboard('{ArrowLeft}')
    expect(second).toHaveFocus()
    expect(readout).toHaveTextContent(`${label(at(11, 8))}: 85 kg`)

    await user.keyboard('{Home}')
    expect(first).toHaveFocus()
    await user.keyboard('{ArrowLeft}')
    expect(first).toHaveFocus()
    await user.keyboard('{End}')
    expect(third).toHaveFocus()
  })

  it('shows the point nearest to a tap anywhere on the chart', async () => {
    renderChart([
      [at(11, 1), 80],
      [at(11, 8), 85],
      [at(11, 15), 82],
    ])
    const [, second] = await findPoints()

    fireEvent.click(screen.getByRole('group', { name: 'Progress chart' }), {
      clientX: x(second) + 30,
      clientY: 10,
    })

    expect(screen.getByRole('status')).toHaveTextContent(`${label(at(11, 8))}: 85 kg`)
  })

  it('sums up the latest and best values in text', () => {
    renderChart([
      [at(11, 1), 80],
      [at(11, 8), 85],
      [at(11, 15), 82],
    ])

    expect(
      screen.getByText(
        `Latest: 82 kg on ${label(at(11, 15))}. Best: 85 kg on ${label(at(11, 8))}. 3 sessions.`,
      ),
    ).toBeInTheDocument()
  })

  it('offers every value as a table, newest first', async () => {
    const user = userEvent.setup()
    renderChart([
      [at(11, 1), 80],
      [at(11, 8), 85],
    ])

    await user.click(screen.getByText('Show data as a table'))

    const rows = screen.getAllByRole('row').map((row) => row.textContent)
    expect(rows).toEqual([
      'DateEstimated 1RM (kg)',
      `${label(at(11, 8))}85 kg`,
      `${label(at(11, 1))}80 kg`,
    ])
  })
})
