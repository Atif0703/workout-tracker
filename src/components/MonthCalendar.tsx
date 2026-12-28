import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useId, useLayoutEffect, useRef, useState } from 'react'
import { firstWeekday, monthGrid, monthOf } from '../lib/calendar.ts'
import { createDoubleTapGuard } from '../lib/doubleTap.ts'
import { cn } from '../lib/utils.ts'
import { Button } from './ui/button.tsx'

interface Props {
  /** The number of workouts by local day, as YYYY-MM-DD, for days that have any. */
  counts: Map<string, number>
  /** Today's local day. */
  today: string
  selected: string | null
  /** Called with null when the selected day is pressed again. */
  onSelect: (day: string | null) => void
}

/** A day as a date to format: at noon, which exists on every day in every time zone. */
function toDate(day: string) {
  const [year, month, date] = day.split('-').map(Number)
  return new Date(year, month - 1, date, 12)
}

const fullDate = (day: string) =>
  toDate(day).toLocaleDateString(undefined, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })

/** A month's days, where those with a workout can be chosen. */
export function MonthCalendar({ counts, today, selected, onSelect }: Props) {
  const current = monthOf(today)
  const first = Math.min(current, ...[...counts.keys()].map(monthOf))
  const [viewed, setViewed] = useState<number | null>(() =>
    selected === null ? null : monthOf(selected),
  )
  // The first workout may have been deleted meanwhile, or the clock set back.
  const month = Math.min(Math.max(viewed ?? current, first), current)
  const [repeatsTap] = useState(createDoubleTapGuard)
  const titleId = useId()

  // A button that goes no further loses the focus, which then goes to the other one.
  const previous = useRef<HTMLButtonElement>(null)
  const next = useRef<HTMLButtonElement>(null)
  const pressed = useRef<HTMLButtonElement | null>(null)
  useLayoutEffect(() => {
    if (pressed.current?.disabled) {
      const other = pressed.current === previous.current ? next : previous
      other.current?.focus()
    }
    pressed.current = null
  }, [month])

  function step(button: HTMLButtonElement, by: number) {
    pressed.current = button
    setViewed(month + by)
  }

  const year = Math.floor(month / 12)
  const weeks = monthGrid(year, month % 12, firstWeekday())
  // Any week without gaps names the weekdays.
  const weekdays = weeks[1].map((day) => toDate(day!))

  return (
    <section className="card pb-1.5" aria-labelledby={titleId}>
      <div className="flex items-center justify-between p-1">
        <Button
          ref={previous}
          type="button"
          variant="ghost"
          size="icon"
          aria-label="Previous month"
          disabled={month <= first}
          onClick={(event) => step(event.currentTarget, -1)}
        >
          <ChevronLeft aria-hidden className="size-6" />
        </Button>
        <h2 id={titleId} className="heading text-center" aria-live="polite">
          {new Date(year, month % 12, 15).toLocaleDateString(undefined, {
            month: 'long',
            year: 'numeric',
          })}
        </h2>
        <Button
          ref={next}
          type="button"
          variant="ghost"
          size="icon"
          aria-label="Next month"
          disabled={month >= current}
          onClick={(event) => step(event.currentTarget, 1)}
        >
          <ChevronRight aria-hidden className="size-6" />
        </Button>
      </div>
      {/* No space at its sides, which the days of a narrow screen need. */}
      <table
        className="w-full table-fixed border-collapse text-center tabular-nums"
        aria-labelledby={titleId}
      >
        <thead>
          <tr>
            {weekdays.map((date) => (
              <th
                key={date.getDay()}
                scope="col"
                className="pb-1 text-xs font-medium text-muted-foreground"
              >
                {date.toLocaleDateString(undefined, { weekday: 'short' })}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {weeks.map((week, index) => (
            <tr key={index}>
              {week.map((day, column) => (
                <td key={column} className="h-12 p-0">
                  {day && (
                    <Day
                      day={day}
                      count={counts.get(day) ?? 0}
                      isToday={day === today}
                      isSelected={day === selected}
                      onPress={(event) => {
                        // The second tap of a double tap would undo the first.
                        if (!repeatsTap(event)) onSelect(day === selected ? null : day)
                      }}
                    />
                  )}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  )
}

interface DayProps {
  day: string
  /** Of its workouts. */
  count: number
  isToday: boolean
  isSelected: boolean
  onPress: (event: MouseEvent) => void
}

function Day({ day, count, isToday, isSelected, onPress }: DayProps) {
  const current = isToday ? 'date' : undefined
  // Today has a frame, and a day with a workout a filled shape, bold digits and a dot.
  const number = (
    <span
      className={cn(
        'relative flex size-10 items-center justify-center rounded-lg border-2 border-transparent',
        count > 0 && 'bg-primary/15 pb-1.5 font-bold text-foreground',
        isToday && 'border-foreground',
        isSelected && 'bg-foreground text-background',
        // Sets the frame apart from the filling.
        isToday && isSelected && 'inset-ring-2 inset-ring-background',
      )}
    >
      {Number(day.slice(-2))}
      {count > 0 && <span className="absolute bottom-1 size-1.5 rounded-full bg-current" />}
    </span>
  )
  const className = 'flex h-12 w-full items-center justify-center'

  if (count === 0) {
    return (
      <div className={cn(className, 'text-muted-foreground')} aria-current={current}>
        {number}
      </div>
    )
  }
  return (
    <button
      type="button"
      className={cn(className, 'button rounded-lg -outline-offset-2')}
      aria-label={`${fullDate(day)}, ${count} ${count === 1 ? 'workout' : 'workouts'}`}
      aria-current={current}
      aria-pressed={isSelected}
      onClick={(event) => onPress(event.nativeEvent)}
    >
      {number}
    </button>
  )
}
