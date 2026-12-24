import { lazy, Suspense } from 'react'
import { dateLabels, formatValue } from '../lib/format.ts'
import type { progressSeries } from '../lib/stats.ts'
import { toDisplay } from '../lib/units.ts'
import type { Unit } from '../types.ts'

// The charting library is large, so it is only fetched once there is something to draw.
const ProgressPlot = lazy(() =>
  import('./ProgressPlot.tsx').then(
    (module) => ({ default: module.ProgressPlot }),
    () => ({ default: () => <p className="chart-plot px-4 text-muted-foreground">Couldn't load the chart.</p> }),
  ),
)

interface Props {
  series: ReturnType<typeof progressSeries>
  unit: Unit
}

export function ProgressChart({ series: { metric, points }, unit }: Props) {
  if (points.length === 0) return <p className="text-muted-foreground">No sets logged yet</p>

  const title = metric === 'reps' ? 'Best reps' : `Estimated 1RM (${unit})`
  const labels = dateLabels(points.map((point) => point.date))
  const shown = points.map(({ date, value }, index) => {
    const converted = metric === 'reps' ? value : toDisplay(value, unit)
    return {
      date,
      value: converted,
      label: labels[index],
      text: formatValue(converted, metric, unit),
    }
  })
  const latest = shown[shown.length - 1]
  const best = shown.reduce((top, point) => (point.value >= top.value ? point : top))

  return (
    <section className="card flex flex-col gap-2 py-4" aria-labelledby="progress-title">
      <h2 id="progress-title" className="heading px-4">
        {title}
      </h2>
      {metric === 'e1rm' && (
        <p className="px-4 text-sm text-muted-foreground">An estimate of the heaviest weight you could lift once.</p>
      )}
      <Suspense
        fallback={
          <>
            <p className="chart-readout" />
            <div className="chart-plot" />
          </>
        }
      >
        <ProgressPlot points={shown} />
      </Suspense>
      <p className="px-4 tabular-nums">
        Latest: {latest.text} on {latest.label}. Best: {best.text} on {best.label}.{' '}
        {shown.length} {shown.length === 1 ? 'session' : 'sessions'}.
      </p>
      <details className="px-4">
        <summary className="min-h-11 content-center font-medium">Show data as a table</summary>
        <table className="w-full text-left tabular-nums">
          <thead>
            <tr>
              <th scope="col" className="py-2">
                Date
              </th>
              <th scope="col" className="py-2 text-right">
                {title}
              </th>
            </tr>
          </thead>
          <tbody>
            {shown.toReversed().map((point) => (
              <tr key={point.date} className="border-t">
                <td className="py-2">{point.label}</td>
                <td className="py-2 text-right font-semibold">{point.text}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </section>
  )
}
