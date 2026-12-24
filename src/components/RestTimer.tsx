import { useEffect, useState } from 'react'

interface Props {
  /** When the rest began, in ms since the epoch; null shows nothing. */
  startedAt: number | null
  seconds: number
}

export function RestTimer({ startedAt, seconds }: Props) {
  if (startedAt === null) return null
  // A new start time remounts the countdown, which also undoes a dismissal.
  return <Countdown key={startedAt} endsAt={startedAt + seconds * 1000} />
}

function Countdown({ endsAt }: { endsAt: number }) {
  const [now, setNow] = useState(() => Date.now())
  const [dismissed, setDismissed] = useState(false)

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

  if (dismissed) return null

  const left = Math.max(0, Math.ceil((endsAt - now) / 1000))
  const clock = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`

  return (
    <div className="rest-timer">
      <div role="timer" aria-label="Rest timer" className="rest-timer-time">
        {left > 0 ? `Rest ${clock}` : 'Rest over'}
      </div>
      <button type="button" aria-label="Dismiss rest timer" onClick={() => setDismissed(true)}>
        Dismiss
      </button>
    </div>
  )
}
