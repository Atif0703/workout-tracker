import type userEvent from '@testing-library/user-event'

type UserEvent = typeof userEvent
/** What the two forms, called directly or after setup(), have in common. */
type Api = Pick<ReturnType<UserEvent['setup']>, 'click' | 'dblClick' | 'type'> & {
  pointer: (input: Parameters<UserEvent['pointer']>[0]) => Promise<unknown>
}

const places = new WeakMap<Element, number>()
let count = 0

/** A place on the screen for each element, away from the others. */
function placeOf(element: Element) {
  if (!places.has(element)) places.set(element, ++count)
  return { clientX: 100, clientY: places.get(element)! * 100 }
}

function withPlaces<T extends Api>(user: T): T {
  const press = async (target: Element, times: number) => {
    const coords = placeOf(target)
    const taps = Array.from({ length: times }, () => ({ keys: '[MouseLeft]', target, coords }))
    await user.pointer([{ target, coords }, ...taps])
  }
  return {
    ...user,
    click: (element: Element) => press(element, 1),
    dblClick: (element: Element) => press(element, 2),
    type: async (element: Element, text: string, options?: Parameters<Api['type']>[2]) => {
      if (!options?.skipClick) await press(element, 1)
      await user.type(element, text, { ...options, skipClick: true })
    },
  }
}

/**
 * jsdom has no layout, so user-event clicks everything at 0, 0: to the app, two different
 * buttons pressed in a row would be a double tap. This gives each element its own place.
 */
export const userEventWithPlaces = (original: UserEvent): UserEvent => ({
  ...withPlaces(original),
  setup: (...options) => withPlaces(original.setup(...options)),
})
