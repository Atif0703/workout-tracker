import { useSyncExternalStore } from 'react'
import { localDay } from '../lib/format.ts'

function subscribe(update: () => void) {
  document.addEventListener('visibilitychange', update)
  return () => document.removeEventListener('visibilitychange', update)
}

/** Today's date, as from localDay. Read again when the app is returned to, maybe days later. */
export const useLocalDay = () => useSyncExternalStore(subscribe, () => localDay(Date.now()))
