import { render, screen } from '@testing-library/react'
import { expect, it } from 'vitest'
import { MonthCalendar } from './MonthCalendar.tsx'

it('still shows which day is today when that is the chosen one', () => {
  const counts = new Map([
    ['2026-12-20', 1],
    ['2026-12-28', 1],
  ])
  const shape = (selected: string, today: string) => {
    const { unmount } = render(
      <MonthCalendar counts={counts} today={today} selected={selected} onSelect={() => {}} />,
    )
    const pressed = screen.getByRole('button', { pressed: true })
    const { className } = pressed.firstElementChild!
    unmount()
    return className.split(' ').filter((name) => name.includes('ring'))
  }

  expect(shape('2026-12-28', '2026-12-28')).not.toEqual([])
  expect(shape('2026-12-20', '2026-12-28')).toEqual([])
})
