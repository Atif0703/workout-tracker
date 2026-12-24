import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useEffect, useState } from 'react'
import { beforeEach, describe, expect, it } from 'vitest'
import { AppProviders } from './AppProviders.tsx'
import { readDialog } from '../test/dialog.ts'
import { pause, tapAt } from '../test/tap.ts'
import { useConfirm, type Confirm, type ConfirmOptions } from './useConfirm.ts'

let confirm: Confirm
/** Every answer, in the order it arrived. */
let answers: [string, boolean][]
/** How often the button behind the dialog was pressed. */
let pressed: number

beforeEach(() => {
  pressed = 0
  answers = []
})

const DELETE: ConfirmOptions = {
  title: 'Delete the workout?',
  description: "This can't be undone.",
  confirmLabel: 'Delete workout',
  destructive: true,
}

async function ask(name: string, options: ConfirmOptions = { ...DELETE, title: name }) {
  answers.push([name, await confirm(options)])
}

/** A screen that asks. */
function Asker() {
  const confirmHere = useConfirm()
  useEffect(() => {
    confirm = confirmHere
  }, [confirmHere])
  const [removed, setRemoved] = useState(false)
  return (
    <>
      <h1 tabIndex={-1}>Screen</h1>
      <button type="button" onClick={() => void ask('Asked', DELETE)}>
        Ask
      </button>
      {!removed && (
        <button
          type="button"
          onClick={() => {
            setRemoved(true)
            void ask('Asked', DELETE)
          }}
        >
          Ask and go
        </button>
      )}
      <button type="button" onClick={() => (pressed += 1)}>
        Behind
      </button>
      <input aria-label="Other" />
    </>
  )
}

function renderAsker() {
  const tree = (shown: boolean) => (
    <AppProviders>
      {shown ? <Asker /> : <h1 tabIndex={-1}>Another screen</h1>}
    </AppProviders>
  )
  const view = render(tree(true))
  return { ...view, leave: () => view.rerender(tree(false)), user: userEvent.setup() }
}

const dialog = () => screen.queryByRole('alertdialog')
const button = (name: string) => screen.getByRole('button', { name })

describe('useConfirm', () => {
  it('shows the question, with the focus on Cancel', async () => {
    const { user } = renderAsker()

    await user.click(button('Ask'))

    expect(dialog()).toHaveAccessibleName('Delete the workout?')
    expect(dialog()).toHaveAccessibleDescription("This can't be undone.")
    expect(button('Cancel')).toHaveFocus()
    expect(answers).toEqual([])
  })

  it.each([
    ['the confirm button', true, () => userEvent.click(button('Delete workout'))],
    ['Cancel', false, () => userEvent.click(button('Cancel'))],
    ['Escape', false, () => userEvent.keyboard('{Escape}')],
  ])('answers with %s: %s, and returns the focus', async (_, answer, act) => {
    const { user } = renderAsker()
    await user.click(button('Ask'))
    await readDialog()

    await act()

    await waitFor(() => expect(answers).toEqual([['Asked', answer]]))
    expect(dialog()).not.toBeInTheDocument()
    await waitFor(() => expect(button('Ask')).toHaveFocus())
  })

  it('moves the focus to the heading if what asked is gone', async () => {
    const { user } = renderAsker()
    await user.click(button('Ask and go'))
    await readDialog()

    await user.click(button('Cancel'))

    await waitFor(() => expect(screen.getByRole('heading', { name: 'Screen' })).toHaveFocus())
  })

  it('asks one question at a time, in order', async () => {
    const { user } = renderAsker()
    button('Ask').focus()
    act(() => {
      void ask('First')
      void ask('Second')
      void ask('Third')
    })

    expect(screen.getAllByRole('alertdialog')).toHaveLength(1)
    expect(dialog()).toHaveAccessibleName('First')
    await readDialog()
    await user.click(button('Delete workout'))

    expect(dialog()).toHaveAccessibleName('Second')
    // Not on the button that was just pressed, which would answer this one too.
    expect(button('Cancel')).toHaveFocus()
    await user.keyboard('{Escape}')

    expect(dialog()).toHaveAccessibleName('Third')
    expect(button('Cancel')).toHaveFocus()
    await readDialog()
    await user.click(button('Delete workout'))

    expect(dialog()).not.toBeInTheDocument()
    expect(answers).toEqual([
      ['First', true],
      ['Second', false],
      ['Third', true],
    ])
    await waitFor(() => expect(button('Ask')).toHaveFocus())
  })

  it('leaves the focus alone if it has already moved on', async () => {
    const { user } = renderAsker()
    await user.click(button('Ask'))
    await readDialog()

    await user.click(button('Cancel'))
    screen.getByRole('textbox', { name: 'Other' }).focus()
    // The dialog returns the focus in a timer.
    await act(() => new Promise((resolve) => setTimeout(resolve, 20)))

    expect(screen.getByRole('textbox', { name: 'Other' })).toHaveFocus()
  })

  it('answers false to everything still open or waiting when the asker goes', async () => {
    const { leave } = renderAsker()
    act(() => {
      void ask('Open')
      void ask('Waiting')
    })

    leave()

    expect(dialog()).not.toBeInTheDocument()
    await waitFor(() =>
      expect(answers).toEqual([
        ['Open', false],
        ['Waiting', false],
      ]),
    )
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Another screen' })).toHaveFocus())
  })

  it('answers false, without asking, once the asker has gone', async () => {
    const { leave } = renderAsker()
    leave()

    await act(() => ask('Late'))

    expect(answers).toEqual([['Late', false]])
    expect(dialog()).not.toBeInTheDocument()
  })

  it('answers false when everything goes', async () => {
    const { unmount } = renderAsker()
    act(() => void ask('Open'))

    unmount()

    await waitFor(() => expect(answers).toEqual([['Open', false]]))
  })
})

describe('a question that has only just appeared', () => {
  const tap = (name: string, clientX = 0) =>
    userEvent.pointer({ keys: '[MouseLeft]', target: button(name), coords: { clientX, clientY: 0 } })

  it('is not confirmed by a second tap, but by a later one', async () => {
    renderAsker()
    await tap('Ask')
    const confirmButton = button('Delete workout')

    await tap('Delete workout')
    await userEvent.dblClick(confirmButton)

    expect(dialog()).toBeInTheDocument()
    expect(answers).toEqual([])
    expect(confirmButton).toBeEnabled()
    await readDialog()
    await tap('Delete workout')
    await waitFor(() => expect(answers).toEqual([['Asked', true]]))
  })

  it('is not confirmed by the keyboard either', async () => {
    const { user } = renderAsker()
    await user.click(button('Ask'))
    button('Delete workout').focus()

    await user.keyboard('{Enter}')

    expect(answers).toEqual([])
    expect(button('Delete workout')).toHaveFocus()
    await readDialog()
    await user.keyboard('{Enter}')
    await waitFor(() => expect(answers).toEqual([['Asked', true]]))
  })

  it('starts afresh for the next in the queue', async () => {
    renderAsker()
    act(() => {
      void ask('First')
      void ask('Second')
    })
    await readDialog()
    await tap('Delete workout')
    expect(dialog()).toHaveAccessibleName('Second')

    await tap('Delete workout')

    expect(dialog()).toHaveAccessibleName('Second')
    expect(answers).toEqual([['First', true]])
    await readDialog()
    await tap('Delete workout')
    await waitFor(() =>
      expect(answers).toEqual([
        ['First', true],
        ['Second', true],
      ]),
    )
  })

  /** A tap made now, which the app only gets to when it is dispatched. */
  const tapMadeNow = (clientX: number) =>
    new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1, clientX })

  it.each(['Cancel', 'Delete workout'])(
    'ignores a tap on %s made too soon, though it is handled late',
    async (name) => {
      renderAsker()
      await tap('Ask', 100)
      const early = tapMadeNow(100)

      await readDialog()
      fireEvent(button(name), early)

      expect(dialog()).toBeInTheDocument()
      expect(answers).toEqual([])
    },
  )

  it('is cancelled by the keyboard once it has been read', async () => {
    const { user } = renderAsker()
    await user.click(button('Ask'))
    await readDialog()

    // The focus starts on Cancel.
    await user.keyboard(' ')

    await waitFor(() => expect(answers).toEqual([['Asked', false]]))
  })

  it('is cancelled at once by Escape', async () => {
    const { user } = renderAsker()
    await user.click(button('Ask'))

    await user.keyboard('{Escape}')

    expect(dialog()).not.toBeInTheDocument()
    await waitFor(() => expect(answers).toEqual([['Asked', false]]))
  })

  it('is cancelled at once by a tap on Cancel, unless that repeats the tap that asked', async () => {
    renderAsker()
    await tap('Ask', 100)

    await tap('Cancel', 110)
    expect(dialog()).toBeInTheDocument()

    await tap('Cancel', 200)
    expect(dialog()).not.toBeInTheDocument()
    await waitFor(() => expect(answers).toEqual([['Asked', false]]))
  })

  it.each(['Cancel', 'Delete workout'])('ignores a held Enter on %s, however long', async (name) => {
    const { user } = renderAsker()
    await user.click(button('Ask'))
    await readDialog()
    button(name).focus()

    // False when the key press is stopped, which also stops the click it would make.
    expect(fireEvent.keyDown(button(name), { key: 'Enter', repeat: true })).toBe(false)
    expect(fireEvent.keyDown(button(name), { key: 'Enter' })).toBe(true)
  })
})

describe('the tap that answers', () => {
  /** Answers with a tap, and returns when that was. */
  async function answerWith(name: string) {
    renderAsker()
    fireEvent.click(button('Ask'))
    await readDialog()
    const time = performance.now()
    tapAt(button(name), { time })
    expect(dialog()).not.toBeInTheDocument()
    return time
  }

  const cases = ['Delete workout', 'Cancel'].flatMap((name) =>
    [120, 300, 499].map((gap) => [name, gap] as const),
  )
  it.each(cases)('on %s does not press what is behind when repeated %d ms later', async (name, gap) => {
    const time = await answerWith(name)

    tapAt(button('Behind'), { x: 320, y: 210, time: time + gap })

    expect(pressed).toBe(0)
  })

  it('still counts when it is repeated more than once', async () => {
    const time = await answerWith('Cancel')

    tapAt(button('Behind'), { time: time + 300 })
    tapAt(button('Behind'), { time: time + 600 })

    expect(pressed).toBe(0)
  })

  it.each([
    ['a tap elsewhere at once', { y: 245 }, 100],
    ['a tap at the same place later', {}, 500],
  ])('leaves %s alone', async (_, place, gap) => {
    const time = await answerWith('Delete workout')

    tapAt(button('Behind'), { ...place, time: time + gap })

    expect(pressed).toBe(1)
  })

  it('leaves the keyboard alone', async () => {
    await answerWith('Delete workout')

    // A click without a pointer, as Enter makes.
    fireEvent.click(button('Behind'))

    expect(pressed).toBe(1)
  })

  it('does not focus a field behind when repeated, but a later tap does', async () => {
    renderAsker()
    fireEvent.click(button('Ask'))
    await readDialog()
    const tap = (target: HTMLElement) =>
      userEvent.pointer({ keys: '[MouseLeft]', target, coords: { clientX: 300, clientY: 200 } })
    const field = screen.getByRole('textbox', { name: 'Other', hidden: true })

    await tap(button('Cancel'))
    await tap(field)
    expect(field).not.toHaveFocus()

    await pause()
    await tap(field)
    expect(field).toHaveFocus()
  })
})
