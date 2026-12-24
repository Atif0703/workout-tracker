import { lazy, useState, type ComponentProps, type ComponentType } from 'react'
import { reloadIfReachable } from '../lib/reload.ts'
import { loadProgressPlot } from './loadProgressPlot.ts'
import type { ProgressPlot } from './ProgressPlot.tsx'
import { Button } from './ui/button.tsx'

type Props = ComponentProps<typeof ProgressPlot> & { onRetry: () => void }

function LoadFailed({ onRetry }: Props) {
  return (
    <div className="flex min-h-64 flex-col items-start gap-3 px-4">
      <p className="text-muted-foreground">Couldn't load the chart.</p>
      <Button variant="secondary" onClick={onRetry}>
        Try again
      </Button>
    </div>
  )
}

// The charting library is large, so it is only fetched once there is something to draw.
// React remembers how a lazy component loaded, so trying again takes a new one.
const lazyPlot = (retrying: boolean) =>
  lazy(() =>
    loadProgressPlot().then(
      // The chart takes no notice of onRetry, which is for the failure.
      ({ ProgressPlot }): { default: ComponentType<Props> } => ({ default: ProgressPlot }),
      () => {
        // Some browsers, Safari among them, fail every later import until a reload.
        if (retrying) void reloadIfReachable()
        return { default: LoadFailed }
      },
    ),
  )

let Plot = lazyPlot(false)

export function LazyProgressPlot(props: Omit<Props, 'onRetry'>) {
  const [, setAttempt] = useState(0)

  function retry() {
    Plot = lazyPlot(true)
    setAttempt((attempt) => attempt + 1)
  }

  return <Plot {...props} onRetry={retry} />
}
