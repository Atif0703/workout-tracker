import 'fake-indexeddb/auto'
import '@testing-library/jest-dom/vitest'
import { cleanup, configure } from '@testing-library/react'
import { afterEach } from 'vitest'

// The 1 second default is too short for findBy and waitFor on a busy machine.
configure({ asyncUtilTimeout: 5000 })

afterEach(cleanup)

// Browsers stamp events on performance.now()'s clock, but jsdom uses Date.now(), which some
// tests stop. Taking off the event's age works with either.
const epochStamp = Object.getOwnPropertyDescriptor(Event.prototype, 'timeStamp')!.get!
Object.defineProperty(Event.prototype, 'timeStamp', {
  configurable: true,
  get(this: Event) {
    return performance.now() - (Date.now() - (epochStamp.call(this) as number))
  },
})
