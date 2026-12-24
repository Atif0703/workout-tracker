import { useEffect, useState } from 'react'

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
    <div className="rest-timer">
      <div role="timer" aria-label="Rest timer" className="rest-timer-time">
        {left > 0 ? `Rest ${clock}` : 'Rest over'}
      </div>
      <button type="button" aria-label="Dismiss rest timer" onClick={onDismiss}>
        Dismiss
      </button>
    </div>
  )
}
