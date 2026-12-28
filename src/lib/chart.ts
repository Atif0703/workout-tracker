const DAY = 24 * 60 * 60 * 1000
// Sizes in pixels: the time axis on a 375px phone and on a 320px one, and a date label.
const AXIS_WIDTH = 280
const NARROW_AXIS_WIDTH = 228
const LABEL_WIDTH = 48
const LABEL_WIDTH_WITH_YEAR = 76
const LABEL_GAP = 8

/** The smallest of 1, 2, 5, 10, 20, 50… that is at least `size`. */
function roundStep(size: number): number {
  const magnitude = 10 ** Math.max(0, Math.floor(Math.log10(size)))
  return [1, 2, 5, 10].find((factor) => factor * magnitude >= size)! * magnitude
}

/**
 * The value axis. It need not start at zero, but spans at least a fifth of the
 * largest value (and at least 4), so a tiny change doesn't look like a big one.
 */
export function valueAxis(values: number[]): { domain: [number, number]; ticks: number[] } {
  // Not spread into Math.min, which takes only so many arguments.
  const min = values.reduce((a, b) => Math.min(a, b))
  const max = values.reduce((a, b) => Math.max(a, b))
  const span = Math.max(max - min, max * 0.2, 4)
  const middle = (min + max) / 2
  const low = Math.max(0, middle - span * 0.65)
  const high = middle + span * 0.65

  const step = roundStep((high - low) / 4)
  const first = Math.floor(low / step)
  const last = Math.ceil(high / step)
  const ticks = Array.from({ length: last - first + 1 }, (_, index) => (first + index) * step)
  return { domain: [first * step, last * step], ticks }
}

/**
 * The time axis for session dates, oldest first: at most three ticks, so their
 * labels fit a phone, never two for the same day or too close to read.
 */
export function dateAxis(dates: number[]): {
  domain: [number, number]
  ticks: number[]
  label: (time: number) => string
  /** Which way a tick's label grows, so that none is cut off at an edge. */
  anchor: (time: number) => 'start' | 'middle' | 'end'
} {
  const first = dates[0]
  const last = dates[dates.length - 1]
  const middle = (first + last) / 2
  const crossesYears = new Date(first).getFullYear() !== new Date(last).getFullYear()
  const label = (time: number) =>
    new Date(time).toLocaleDateString(undefined, {
      day: 'numeric',
      month: 'short',
      year: crossesYears ? 'numeric' : undefined,
    })
  const labelWidth = crossesYears ? LABEL_WIDTH_WITH_YEAR : LABEL_WIDTH

  // Less than two days of data is shown in a two-day window, so that hours don't look like weeks.
  const short = last - first < 2 * DAY
  const domain: [number, number] = short ? [middle - DAY, middle + DAY] : [first, last]
  const pixels = (time: number) => (time / (domain[1] - domain[0])) * AXIS_WIDTH

  function anchor(time: number) {
    if (pixels(time - domain[0]) < labelWidth / 2) return 'start'
    if (pixels(domain[1] - time) < labelWidth / 2) return 'end'
    return 'middle'
  }

  let ticks = [first, middle, last]
  if (short) {
    // Judged on the narrower axis, so that two labels never touch on a small phone.
    const apart = pixels(last - first) * (NARROW_AXIS_WIDTH / AXIS_WIDTH)
    const roomForTwo = label(first) !== label(last) && apart >= labelWidth + LABEL_GAP
    ticks = roomForTwo ? [first, last] : [middle]
  }
  return { domain, ticks, label, anchor }
}
