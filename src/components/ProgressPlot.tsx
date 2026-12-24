import { useCallback, useMemo, useState, type KeyboardEvent, type MouseEvent } from 'react'
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  XAxis,
  YAxis,
  type XAxisTickContentProps,
} from 'recharts'
import { dateAxis, valueAxis } from '../lib/chart.ts'

const HEIGHT = 220
// With more points than this, a full outline around each would hide the line.
const DENSE = 20
// The radius of the area around a point that counts as tapping it.
const HIT_RADIUS = 12
// Constants, because a new object or function on an axis makes Recharts draw the points anew.
const MARGIN = { top: 8, right: 4, bottom: 0, left: 0 }
const DATE_PADDING = { left: 8, right: 8 }
// Recharts writes this as an inline style, which a stylesheet could not change.
const VALUE_TICK = { fill: 'var(--muted-foreground)' }

interface Point {
  date: number
  value: number
  /** The date as text. */
  label: string
  /** The value with its unit. */
  text: string
}

/**
 * The index of the point that was tapped. On or near points that is the closest one;
 * elsewhere on the chart it is the closest by date, then by height.
 */
function tappedPoint(event: MouseEvent<HTMLElement>): number {
  const box = event.currentTarget.getBoundingClientRect()
  const offsets = [...event.currentTarget.querySelectorAll('.chart-dot')].map((dot, index) => {
    const x = Math.abs(Number(dot.getAttribute('cx')) - (event.clientX - box.left))
    const y = Math.abs(Number(dot.getAttribute('cy')) - (event.clientY - box.top))
    return { index, x, y, distance: Math.hypot(x, y) }
  })
  const touched = offsets.filter((offset) => offset.distance <= HIT_RADIUS)
  const [nearest] = touched.length
    ? touched.sort((a, b) => a.distance - b.distance)
    : offsets.sort((a, b) => a.x - b.x || a.y - b.y)
  return nearest.index
}

export function ProgressPlot({ points }: { points: Point[] }) {
  const [selected, setSelected] = useState<number | null>(null)
  const current = selected === null ? undefined : points[selected]
  // One tab stop for the whole line; the arrow keys move along it.
  const tabStop = current ? selected : points.length - 1
  const dense = points.length > DENSE
  // Kept between renders for the same reason, or a focused point would lose focus.
  const dates = useMemo(() => dateAxis(points.map((point) => point.date)), [points])
  const values = useMemo(() => valueAxis(points.map((point) => point.value)), [points])
  const dateTick = useCallback(
    ({ x, y, payload }: XAxisTickContentProps) => (
      <text x={x} y={y} dy="0.71em" textAnchor={dates.anchor(payload.value)}>
        {dates.label(payload.value)}
      </text>
    ),
    [dates],
  )

  const dot = (container: Element, index: number) =>
    container.querySelector<SVGGElement>(`[data-index="${index}"]`)

  function select(event: MouseEvent<HTMLElement>) {
    const index = tappedPoint(event)
    setSelected(index)
    // A tap focuses whichever hit area is on top, so focus is moved to the chosen point.
    dot(event.currentTarget, index)?.focus({ preventScroll: true })
  }

  function move(event: KeyboardEvent<SVGGElement>, index: number) {
    const target = {
      ArrowLeft: index - 1,
      ArrowRight: index + 1,
      Home: 0,
      End: points.length - 1,
    }[event.key]
    if (target === undefined) return
    event.preventDefault()
    const svg = event.currentTarget.ownerSVGElement
    if (svg) dot(svg, target)?.focus()
  }

  return (
    <>
      <p className="chart-readout" role="status">
        {current ? (
          <>
            <span>{current.label}: </span>
            <strong className="font-display text-3xl leading-none font-extrabold text-foreground tabular-nums">
              {current.text}
            </strong>
          </>
        ) : (
          'Tap a point for its date and value.'
        )}
      </p>
      <div
        className={dense ? 'chart-plot dense' : 'chart-plot'}
        role="group"
        aria-label="Progress chart"
        onClick={select}
      >
        <ResponsiveContainer height={HEIGHT}>
          <LineChart
            data={points}
            margin={MARGIN}
            accessibilityLayer={false}
          >
            <CartesianGrid vertical={false} />
            <XAxis
              dataKey="date"
              type="number"
              scale="time"
              domain={dates.domain}
              ticks={dates.ticks}
              interval={0}
              padding={DATE_PADDING}
              tickLine={false}
              tick={dateTick}
            />
            <YAxis
              domain={values.domain}
              ticks={values.ticks}
              interval={0}
              width={40}
              axisLine={false}
              tickLine={false}
              tick={VALUE_TICK}
            />
            <Line
              dataKey="value"
              stroke="var(--primary)"
              strokeWidth={3}
              isAnimationActive={false}
              activeDot={false}
              dot={({ cx, cy, index }) => (
                <g
                  key={index}
                  className="chart-point"
                  role="button"
                  tabIndex={index === tabStop ? 0 : -1}
                  aria-label={`${points[index].label}: ${points[index].text}`}
                  data-index={index}
                  onFocus={() => setSelected(index)}
                  onKeyDown={(event) => move(event, index)}
                >
                  <circle cx={cx} cy={cy} r={HIT_RADIUS} fill="transparent" />
                  <circle
                    className={index === selected ? 'chart-dot selected' : 'chart-dot'}
                    cx={cx}
                    cy={cy}
                    r={index === selected ? 7 : dense ? 4.5 : 5}
                  />
                </g>
              )}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </>
  )
}
