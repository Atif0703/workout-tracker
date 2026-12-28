import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Link, MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { db } from '../db/db.ts'
import { nextMoment } from '../db/moment.ts'
import * as repo from '../db/repo.ts'
import { MAX_NOTE } from '../lib/validate.ts'
import { ExerciseDetail } from '../screens/ExerciseDetail.tsx'
import { exerciseId, resetDatabase } from '../test/data.ts'
import { ExerciseNote } from './ExerciseNote.tsx'
import { UnsavedNotes } from './UnsavedNotes.tsx'

let squat: number
beforeEach(async () => {
  await resetDatabase()
  squat = await exerciseId('Squat')
})
afterEach(() => {
  vi.restoreAllMocks()
  Reflect.deleteProperty(document, 'visibilityState')
})

function renderExercise() {
  const view = render(
    <MemoryRouter initialEntries={[`/exercises/${squat}`]}>
      <Routes>
        <Route path="/exercises/:id" element={<ExerciseDetail />} />
      </Routes>
    </MemoryRouter>,
  )
  return { ...view, user: userEvent.setup() }
}

const field = () => screen.findByRole('textbox', { name: 'Note' })
const stored = async () => (await repo.getExercise(squat))?.note
const expectStored = (note: string | undefined) =>
  waitFor(async () => expect(await stored()).toBe(note))
const later = (time: number) => act(() => new Promise((resolve) => setTimeout(resolve, time)))

describe('the note of an exercise', () => {
  it('is a labelled field of several lines, with what is stored', async () => {
    await repo.setExerciseNote(squat, 'Seat 4\nSlow')
    renderExercise()

    expect(await field()).toHaveValue('Seat 4\nSlow')
    expect((await field()).tagName).toBe('TEXTAREA')
    expect(await field()).toHaveAttribute('maxlength', String(MAX_NOTE))
  })

  it('is saved with every change, without changing the text', async () => {
    const { user } = renderExercise()

    await user.type(await field(), 'S')
    expect(await stored()).toBe('S')
    await user.type(await field(), 'eat 4 ')
    expect(await stored()).toBe('Seat 4')
    await later(100)
    expect(await field()).toHaveValue('Seat 4 ')
    await user.type(await field(), 'high')

    expect(await field()).toHaveValue('Seat 4 high')
    expect(await stored()).toBe('Seat 4 high')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('never takes its own writes for those of another tab, however slow', async () => {
    const edit = repo.editExerciseNote
    vi.spyOn(repo, 'editExerciseNote').mockImplementation(async (...args) => {
      const result = await edit(...args)
      await new Promise((resolve) => setTimeout(resolve, 30))
      return result
    })
    const user = userEvent.setup({ delay: 7 })
    renderExercise()

    await user.type(await field(), 'Seat 4, slow and deep')
    await user.type(await field(), '{Backspace>10/}')
    await later(400)

    expect(await field()).toHaveValue('Seat 4, slo')
    expect(await stored()).toBe('Seat 4, slo')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('keeps the other fields of the exercise as they are stored', async () => {
    const { user } = renderExercise()
    await field()
    await db.exercises.update(squat, { custom: true })

    await user.type(await field(), 'Seat 4')

    expect(await repo.getExercise(squat)).toEqual({
      id: squat,
      name: 'Squat',
      custom: true,
      note: 'Seat 4',
    })
  })

  it('does not read the sessions again', async () => {
    const read = vi.spyOn(repo, 'getSessions')
    const { user } = renderExercise()

    await user.type(await field(), 'Seat 4')
    await later(100)

    expect(read).toHaveBeenCalledTimes(1)
  })

  it('is saved at once on leaving the screen', async () => {
    const { user, unmount } = renderExercise()

    await user.type(await field(), 'Seat 4')
    unmount()

    expect(await stored()).toBe('Seat 4')
  })

  it.each([
    ['the page is hidden', () => {
      Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' })
      document.dispatchEvent(new Event('visibilitychange'))
    }],
    ['the page is closed', () => window.dispatchEvent(new Event('pagehide'))],
  ])('is saved at once when %s', async (_, hide) => {
    const { user } = renderExercise()

    await user.type(await field(), 'Seat 4')
    act(hide)

    expect(await stored()).toBe('Seat 4')
  })

  it('is removed when emptied', async () => {
    await repo.setExerciseNote(squat, 'Seat 4')
    const { user } = renderExercise()

    await user.clear(await field())
    await user.tab()

    await expectStored(undefined)
    expect(await field()).toHaveValue('')
  })

  it('writes nothing if nothing was typed', async () => {
    const save = vi.spyOn(repo, 'editExerciseNote')
    const { user, unmount } = renderExercise()

    await user.click(await field())
    await user.tab()
    unmount()

    expect(save).not.toHaveBeenCalled()
  })

  it('says how long it can be once that is reached', async () => {
    const { user } = renderExercise()
    fireEvent.change(await field(), { target: { value: 'x'.repeat(MAX_NOTE - 1) } })
    expect(screen.queryByText(/The most/)).not.toBeInTheDocument()

    await user.type(await field(), 'yz')

    expect(await field()).toHaveValue('x'.repeat(MAX_NOTE - 1) + 'y')
    expect(screen.getByText(`The most a note can hold is ${MAX_NOTE} characters.`)).toBeVisible()
  })

})

/** What another tab does: a write that this page's field knows nothing of. */
const elsewhere = (note: string) => act(() => repo.setExerciseNote(squat, note))
const textarea = async () => (await field()) as HTMLTextAreaElement
const alert = () => screen.queryByRole('alert')

/** Makes saving fail until the returned function is called. */
function breakSaving() {
  const spy = vi.spyOn(repo, 'editExerciseNote').mockRejectedValue(new Error('full'))
  return () => spy.mockRestore()
}

describe('a note changed in another tab', () => {
  it('is shown, also in the field that has the focus', async () => {
    await repo.setExerciseNote(squat, 'Seat 4')
    const { user } = renderExercise()
    await user.type(await field(), '!')

    await elsewhere('Seat 5')
    await waitFor(async () => expect(await field()).toHaveValue('Seat 5'))
    await user.type(await field(), '?')

    await expectStored('Seat 5?')
    expect(alert()).not.toBeInTheDocument()
  })

  it.each([
    ['before', 2, 'Low bar. Seat 4', 11],
    ['after', 2, 'Seat 4. Low bar', 2],
  ])('leaves the cursor at its text when the change is %s it', async (_, cursor, text, moved) => {
    await repo.setExerciseNote(squat, 'Seat 4')
    renderExercise()
    const input = await textarea()
    act(() => input.focus())
    input.setSelectionRange(cursor, cursor)

    await elsewhere(text)
    await waitFor(() => expect(input).toHaveValue(text))

    expect(input.selectionStart).toBe(moved)
    expect(input.selectionEnd).toBe(moved)
  })

  it('does not touch the field if only outer spaces differ', async () => {
    const { user } = renderExercise()
    await user.type(await field(), 'Seat 4 ')
    ;(await textarea()).setSelectionRange(3, 3)

    await elsewhere('Seat 4')
    await later(100)

    expect(await field()).toHaveValue('Seat 4 ')
    expect((await textarea()).selectionStart).toBe(3)
  })

  it('is not overwritten by what is typed before it was seen', async () => {
    await repo.setExerciseNote(squat, 'Seat 4')
    const { user } = renderExercise()
    const input = await field()
    // The write of the other tab comes first, but this page has not read it yet.
    void repo.setExerciseNote(squat, 'Seat 5')
    fireEvent.change(input, { target: { value: 'Seat 4!' } })

    expect(await screen.findByRole('alert')).toHaveTextContent('changed in another tab')
    expect(await field()).toHaveValue('Seat 4!')
    expect(screen.getByText('Seat 5')).toBeInTheDocument()
    expect(await stored()).toBe('Seat 5')
    // Typing on doesn't settle it.
    await user.type(await field(), '!')
    await later(50)
    expect(await stored()).toBe('Seat 5')
    expect(alert()).toBeInTheDocument()
  })

  /** Mine failed to be saved, and then the other one was stored. */
  async function conflict(other = 'Seat 5') {
    await repo.setExerciseNote(squat, 'Seat 4')
    const view = renderExercise()
    const repair = breakSaving()
    await view.user.type(await field(), ', mine')
    await screen.findByRole('alert')
    repair()
    await elsewhere(other)
    await waitFor(() => expect(alert()).toHaveTextContent('changed in another tab'))
    return view
  }

  it('is not overwritten by leaving with an old text, which waits for a choice', async () => {
    const { user, unmount } = await conflict()
    await user.tab()
    unmount()
    await later(50)
    expect(await stored()).toBe('Seat 5')

    renderExercise()

    expect(await field()).toHaveValue('Seat 4, mine')
    expect(screen.getByText('Seat 5')).toBeInTheDocument()
    expect(alert()).toHaveTextContent('changed in another tab')
  })

  it('is replaced by "Keep mine"', async () => {
    const { user } = await conflict()

    await user.click(screen.getByRole('button', { name: 'Keep mine' }))

    await expectStored('Seat 4, mine')
    await waitFor(() => expect(alert()).not.toBeInTheDocument())
    expect(await field()).toHaveValue('Seat 4, mine')
    await user.type(await field(), '!')
    await expectStored('Seat 4, mine!')
  })

  it('replaces mine by "Use the other one"', async () => {
    const { user, unmount } = await conflict()

    await user.click(screen.getByRole('button', { name: 'Use the other one' }))

    expect(await field()).toHaveValue('Seat 5')
    expect(alert()).not.toBeInTheDocument()
    unmount()
    await later(50)
    expect(await stored()).toBe('Seat 5')
  })

  it('says so if the other one is empty', async () => {
    await conflict('')

    expect(screen.getByText('The other one is empty.')).toBeInTheDocument()
  })

  it('is asked about again if it changed once more', async () => {
    const { user } = await conflict()
    void repo.setExerciseNote(squat, 'Seat 6')
    fireEvent.click(screen.getByRole('button', { name: 'Keep mine' }))

    expect(await screen.findByText('Seat 6')).toBeInTheDocument()
    expect(await stored()).toBe('Seat 6')
    await user.click(screen.getByRole('button', { name: 'Keep mine' }))
    await expectStored('Seat 4, mine')
  })

  it('needs no choice if both are the same', async () => {
    const { user } = await conflict('Seat 4, mine!')

    await user.type(await field(), '!')

    await waitFor(() => expect(alert()).not.toBeInTheDocument())
    expect(await stored()).toBe('Seat 4, mine!')
  })
})

describe('a note that cannot be saved', () => {
  it('stays, says so, and can be tried again', async () => {
    const repair = breakSaving()
    const { user } = renderExercise()

    await user.type(await field(), 'Seat 4')
    await user.tab()

    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't save your note.")
    expect(await field()).toHaveValue('Seat 4')

    repair()
    await user.click(screen.getByRole('button', { name: 'Try again' }))
    await expectStored('Seat 4')
    await waitFor(() => expect(alert()).not.toBeInTheDocument())
  })

  it('is still there after leaving the screen and coming back', async () => {
    const repair = breakSaving()
    const { user, unmount } = renderExercise()
    await user.type(await field(), 'Seat 4')
    unmount()
    await later(50)

    renderExercise()

    expect(await field()).toHaveValue('Seat 4')
    expect(alert()).toHaveTextContent("Couldn't save your note.")
    repair()
    await user.click(screen.getByRole('button', { name: 'Try again' }))
    await expectStored('Seat 4')
  })

  it('says so also when it fails only after leaving and coming back', async () => {
    let fail: (error: Error) => void = () => {}
    vi.spyOn(repo, 'editExerciseNote').mockImplementation(
      () => new Promise((_, reject) => (fail = reject)),
    )
    const { unmount } = renderExercise()
    fireEvent.change(await field(), { target: { value: 'Seat 4' } })
    unmount()
    renderExercise()
    expect(await field()).toHaveValue('Seat 4')
    expect(alert()).not.toBeInTheDocument()

    act(() => fail(new Error('full')))

    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't save your note.")
  })
})

describe('leaving with a note that is not saved', () => {
  function renderApp() {
    render(
      <MemoryRouter initialEntries={[`/exercises/${squat}`]}>
        <UnsavedNotes />
        <Link to="/">Leave</Link>
        <Routes>
          <Route path="/" element={<p>Today screen</p>} />
          <Route path="/exercises/:id" element={<ExerciseDetail />} />
        </Routes>
      </MemoryRouter>,
    )
    return userEvent.setup()
  }

  it('is mentioned on the next screen, with the way back, until it is saved', async () => {
    const repair = breakSaving()
    const user = renderApp()
    await user.type(await field(), 'Seat 4')
    // The exercise's own screen says so itself.
    await waitFor(() => expect(screen.getAllByRole('alert')).toHaveLength(1))

    await user.click(screen.getByRole('link', { name: 'Leave' }))
    expect(await screen.findByRole('alert')).toHaveTextContent("Your note on Squat isn't saved.")
    repair()
    await user.click(screen.getByRole('link', { name: 'Open' }))

    expect(await field()).toHaveValue('Seat 4')
    await user.click(screen.getByRole('button', { name: 'Try again' }))
    await expectStored('Seat 4')
    await user.click(screen.getByRole('link', { name: 'Leave' }))
    await screen.findByText('Today screen')
    expect(alert()).not.toBeInTheDocument()
  })

  it('is one message for several notes, and keeps clear what gets the focus', async () => {
    breakSaving()
    const { unmount } = renderExercise()
    await userEvent.type(await field(), 'Seat 4')
    await screen.findByRole('alert')
    unmount()
    const others = await Promise.all(['Deadlift', 'Plank'].map(exerciseId))
    for (const id of others) {
      const { unmount } = render(
        <ExerciseNote exercise={(await repo.getExercise(id))!} readAt={nextMoment()} />,
      )
      fireEvent.change(await field(), { target: { value: 'Mine' } })
      await screen.findByRole('alert')
      unmount()
    }
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(70)

    const { unmount: leave } = render(
      <MemoryRouter>
        <UnsavedNotes />
      </MemoryRouter>,
    )

    // Leaving tries to save the last one once more.
    expect(
      await screen.findByText("Your notes on Squat and 2 more exercises aren't saved."),
    ).toBeInTheDocument()
    expect(screen.getAllByRole('alert')).toHaveLength(1)
    expect(screen.getAllByRole('link', { name: 'Open' })).toHaveLength(1)
    expect(document.documentElement.style.getPropertyValue('--notice-padding')).toContain('70px')
    leave()
    expect(document.documentElement.style.getPropertyValue('--notice-padding')).toBe('')
  })

  it('says nothing if it is saved after all', async () => {
    const repair = breakSaving()
    const user = renderApp()
    await user.type(await field(), 'Seat 4')
    await screen.findByRole('alert')
    repair()

    await user.click(screen.getByRole('link', { name: 'Leave' }))

    await expectStored('Seat 4')
    expect(alert()).not.toBeInTheDocument()
  })
})
