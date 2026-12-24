/** Focuses the screen's heading: the place to go when what had the focus is gone. */
export const focusTitle = () =>
  document.querySelector<HTMLElement>('h1')?.focus({ preventScroll: true })

/** Whether nothing has the focus, as after its element was removed. */
export const isFocusLost = () =>
  document.activeElement === null || document.activeElement === document.body
