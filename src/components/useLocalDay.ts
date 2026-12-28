import { useSyncExternalStore } from 'react'
import { localDay } from '../lib/format.ts'

// The longest, in ms, to go without looking at the clock: timers stand still while a device
// sleeps, so one set for midnight could be hours late.
const LONGEST_WAIT = 60_000

/** How long until the next local day begins, which is not always at 0:00 or in 24 hours. */
function untilTomorrow() {
  const now = new Date()
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).getTime() - now.getTime()
}

function subscribe(update: () => void) {
  let timer: ReturnType<typeof setTimeout>
  function wait() {
    timer = setTimeout(
      () => {
        update()
        wait()
      },
      Math.min(untilTomorrow(), LONGEST_WAIT),
    )
  }
  wait()
  document.addEventListener('visibilitychange', update)
  return () => {
    clearTimeout(timer)
    document.removeEventListener('visibilitychange', update)
  }
}

/** Today's date, as from localDay. Changes at midnight, also after the device was asleep. */
export const useLocalDay = () => useSyncExternalStore(subscribe, () => localDay(Date.now()))
