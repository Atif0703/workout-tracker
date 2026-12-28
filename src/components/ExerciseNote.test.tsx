import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as repo from '../db/repo.ts'
import { MAX_NOTE } from '../lib/validate.ts'
import { ExerciseDetail } from '../screens/ExerciseDetail.tsx'
import { exerciseId, resetDatabase } from '../test/data.ts'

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

  it('is saved after a pause in typing, once, without changing the text', async () => {
    const save = vi.spyOn(repo, 'setExerciseNote')
    const { user } = renderExercise()

    await user.type(await field(), 'Seat 4 ')
    expect(save).not.toHaveBeenCalled()

    await expectStored('Seat 4')
    await later(100)
    expect(await field()).toHaveValue('Seat 4 ')
    await user.type(await field(), 'high')
    expect(await field()).toHaveValue('Seat 4 high')
    await expectStored('Seat 4 high')
    expect(save).toHaveBeenCalledTimes(2)
  })

  it('is saved at once on leaving the field', async () => {
    const save = vi.spyOn(repo, 'setExerciseNote')
    const { user } = renderExercise()

    await user.type(await field(), 'Seat 4')
    await user.tab()

    expect(save).toHaveBeenCalledExactlyOnceWith(squat, 'Seat 4')
    await expectStored('Seat 4')
    // The pause that was being waited for is over too.
    await later(700)
    expect(save).toHaveBeenCalledOnce()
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
    const save = vi.spyOn(repo, 'setExerciseNote')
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

  it('shows a change from another tab, but not over what is being typed', async () => {
    const { user } = renderExercise()
    await field()
    await act(() => repo.setExerciseNote(squat, 'Seat 5'))
    await waitFor(async () => expect(await field()).toHaveValue('Seat 5'))

    await user.type(await field(), '!')
    await act(() => repo.setExerciseNote(squat, 'Seat 6'))
    await later(100)

    expect(await field()).toHaveValue('Seat 5!')
    await user.tab()
    await expectStored('Seat 5!')
  })
})

describe('a note that cannot be saved', () => {
  it('stays, says so, and can be tried again', async () => {
    const save = vi.spyOn(repo, 'setExerciseNote').mockRejectedValue(new Error('full'))
    const { user } = renderExercise()

    await user.type(await field(), 'Seat 4')
    await user.tab()

    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't save your note.")
    expect(await field()).toHaveValue('Seat 4')

    save.mockRestore()
    await user.click(screen.getByRole('button', { name: 'Try again' }))
    await expectStored('Seat 4')
    await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument())
  })

  it('is still there after leaving the screen and coming back', async () => {
    const save = vi.spyOn(repo, 'setExerciseNote').mockRejectedValue(new Error('full'))
    const { user, unmount } = renderExercise()
    await user.type(await field(), 'Seat 4')
    unmount()
    await later(50)

    renderExercise()

    expect(await field()).toHaveValue('Seat 4')
    expect(screen.getByRole('alert')).toHaveTextContent("Couldn't save your note.")
    save.mockRestore()
    await user.click(screen.getByRole('button', { name: 'Try again' }))
    await expectStored('Seat 4')
  })
})
