import { useEffect, useState } from 'react'
import { cn } from '../lib/utils.ts'
import { Button } from './ui/button.tsx'

interface Props {
  /** When the rest began, in ms since the epoch; null shows nothing. */
  startedAt: number | null
  seconds: number
  /** The user is done with the timer: the parent clears startedAt. */
  onDismiss: () => void
}

export function RestTimer({ startedAt, seconds, onDismiss }: Props) {
  if (startedAt === null) return null
  // A new start time remounts the countdown, so it reads the clock afresh.
  return <Countdown key={startedAt} endsAt={startedAt + seconds * 1000} onDismiss={onDismiss} />
}

function Countdown({ endsAt, onDismiss }: { endsAt: number; onDismiss: () => void }) {
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    // Time left is always worked out from the clock, so throttled or paused
    // intervals (a locked phone) only delay the redraw.
    const update = () => setNow(Date.now())
    const interval = setInterval(update, 250)
    document.addEventListener('visibilitychange', update)
    return () => {
      clearInterval(interval)
      document.removeEventListener('visibilitychange', update)
    }
  }, [])

  const left = Math.max(0, Math.ceil((endsAt - now) / 1000))
  const clock = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`

  return (
    <div
      className={cn(
        'flex items-center justify-between gap-2 rounded-xl border-2 py-1.5 pr-2 pl-4 transition-colors duration-150',
        left > 0
          ? 'border-primary bg-primary text-primary-foreground'
          : 'border-foreground bg-raised',
      )}
    >
      <div
        role="timer"
        aria-label="Rest timer"
        className="flex items-baseline gap-3 font-display text-4xl leading-none font-extrabold tabular-nums"
      >
        {left > 0 ? (
          <>
            <span className="font-sans text-base font-bold">Rest </span>
            {clock}
          </>
        ) : (
          'Rest over'
        )}
      </div>
      <Button
        type="button"
        variant="ghost"
        className="text-inherit"
        aria-label="Dismiss rest timer"
        onClick={onDismiss}
      >
        Dismiss
      </Button>
    </div>
  )
}
