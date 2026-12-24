import { act, fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { tapAt } from '../test/tap.ts'
import { DoubleTapProvider } from './DoubleTapProvider.tsx'

/** What was pressed, in order. */
let pressed: string[]
beforeEach(() => {
  pressed = []
})
afterEach(() => {
  Reflect.deleteProperty(document, 'elementFromPoint')
})

/** A screen on which "Go" makes other controls appear or change, as `after` says. */
function Screen({ after }: { after: 'gone' | 'stays' | 'renamed' | 'replaced' }) {
  const [version, setVersion] = useState(0)
  const press = (name: string) => () => void pressed.push(name)
  const isGone = after === 'gone' && version > 0
  return (
    <>
      {!isGone && (
        <button
          key={after === 'replaced' ? version : 'same'}
          type="button"
          onClick={() => {
            pressed.push('Go')
            setVersion(version + 1)
          }}
        >
          <svg data-testid="icon" />
          <span>{after === 'renamed' && version > 0 ? 'Went' : 'Go'}</span>
        </button>
      )}
      <button type="button" onClick={press('Other')}>
        Other
      </button>
      <a href="#there" onClick={press('Link')}>
        Link
      </a>
      <input aria-label="First" />
      <input aria-label="Second" />
      <label>
        Check <input type="checkbox" onChange={press('Check')} />
      </label>
      <p>Text</p>
    </>
  )
}

function renderScreen(after: 'gone' | 'stays' | 'renamed' | 'replaced' = 'stays') {
  render(
    <DoubleTapProvider>
      <Screen after={after} />
    </DoubleTapProvider>,
  )
}

const button = (name: string) => screen.getByRole('button', { name })
const field = (name: string) => screen.getByRole('textbox', { name })

/** jsdom has no layout: says what is at the place of the first tap. */
function stillThere(element: Element | null) {
  document.elementFromPoint = vi.fn(() => element)
}

describe('the second tap of a double tap', () => {
  it.each(['gone', 'stays'] as const)(
    'is ignored on another button when the first %s',
    (after) => {
      renderScreen(after)

      tapAt(button('Go'), { time: 1000 })
      tapAt(button('Other'), { x: 320, y: 215, time: 1300 })
      tapAt(screen.getByRole('link'), { time: 1700 })

      expect(pressed).toEqual(['Go'])
    },
  )

  it('is ignored on a copy that replaced the button', () => {
    renderScreen('replaced')

    tapAt(button('Go'), { time: 1000 })
    tapAt(button('Go'), { time: 1300 })

    expect(pressed).toEqual(['Go'])
  })

  it('counts on the same button, though that has changed its text', () => {
    renderScreen('renamed')

    tapAt(button('Go'), { time: 1000 })
    tapAt(button('Went'), { time: 1200 })
    tapAt(button('Went'), { time: 1400 })

    expect(pressed).toEqual(['Go', 'Go', 'Go'])
  })

  it('counts when it hits another part of the same button', () => {
    renderScreen()

    tapAt(screen.getByTestId('icon') as unknown as HTMLElement, { time: 1000 })
    tapAt(screen.getByText('Go'), { time: 1200 })
    tapAt(button('Go'), { time: 1400 })

    expect(pressed).toEqual(['Go', 'Go', 'Go'])
  })

  it.each([
    ['elsewhere', { y: 240, time: 1100 }],
    ['later', { time: 1500 }],
  ])('counts on another button when it is made %s', (_, tap) => {
    renderScreen('gone')

    tapAt(button('Go'), { time: 1000 })
    tapAt(button('Other'), tap)

    expect(pressed).toEqual(['Go', 'Other'])
  })

  it('does not reach past plain text either, where it would start afresh', () => {
    renderScreen('gone')

    tapAt(button('Go'), { time: 1000 })
    tapAt(screen.getByText('Text'), { time: 1200 })
    tapAt(button('Other'), { time: 1400 })

    expect(pressed).toEqual(['Go'])
  })

  it('counts when the first hit nothing, as when aiming again', () => {
    renderScreen()

    tapAt(screen.getByText('Text'), { time: 1000 })
    tapAt(button('Other'), { x: 310, time: 1200 })

    expect(pressed).toEqual(['Other'])
  })
})

describe('a label', () => {
  // A browser follows a click on a label with one on its input, at the same place, that looks
  // like another tap (jsdom's does not).
  it('is one control with its input', () => {
    renderScreen()
    const input = screen.getByRole('checkbox')

    expect(tapAt(input, { time: 1000 })).toBe(true)
    expect(input).toBeChecked()
    expect(tapAt(screen.getByText('Check'), { time: 1100 })).toBe(true)
    expect(input).not.toBeChecked()

    expect(pressed).toEqual(['Check', 'Check'])
  })
})

describe('fields', () => {
  const tap = (target: Element, clientX = 300) =>
    userEvent.pointer({ keys: '[MouseLeft]', target, coords: { clientX, clientY: 200 } })

  it('can be tapped one after the other, though they are close', async () => {
    renderScreen()
    stillThere(field('First'))

    await tap(field('First'))
    await tap(field('Second'), 330)

    expect(field('Second')).toHaveFocus()
  })

  it('are not focused if they moved under the finger', async () => {
    renderScreen()
    stillThere(field('Second'))

    await tap(field('First'))
    await tap(field('Second'))

    expect(field('First')).toHaveFocus()
  })

  it('do not let a tap through to a button that moved there', async () => {
    renderScreen()
    stillThere(button('Other'))

    await tap(field('First'))
    await tap(button('Other'))

    expect(pressed).toEqual([])
    expect(field('First')).toHaveFocus()
  })
})

describe('a click without a finger', () => {
  it('is never ignored', () => {
    renderScreen('gone')
    tapAt(button('Go'), { time: 1000 })

    // As from Enter, and from a script.
    fireEvent.click(button('Other'))
    act(() => button('Other').click())

    expect(pressed).toEqual(['Go', 'Other', 'Other'])
  })

  it('is not taken for the end of a press that was ignored', () => {
    renderScreen('gone')
    const press = { clientX: 300, clientY: 200, detail: 1 }
    fireEvent.click(button('Go'), press)
    expect(fireEvent.mouseDown(button('Other'), press)).toBe(false)

    fireEvent.click(button('Other'))

    expect(pressed).toEqual(['Go', 'Other'])
  })
})
