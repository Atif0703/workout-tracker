import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, Link, Outlet, RouterProvider } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AppProviders } from '../components/AppProviders.tsx'
import { db } from '../db/db.ts'
import * as repo from '../db/repo.ts'
import { exerciseId, finishedWorkout, resetDatabase } from '../test/data.ts'
import { readDialog } from '../test/dialog.ts'
import { pause, tapAt } from '../test/tap.ts'
import { RoutineEditor } from './RoutineEditor.tsx'

beforeEach(resetDatabase)
afterEach(() => {
  vi.restoreAllMocks()
})

const ids = (...names: string[]) => Promise.all(names.map(exerciseId))

/** Opens the editor from Today, or directly with nothing before it. */
async function open(path: string, { directly = false } = {}) {
  const screens = (
    <AppProviders>
      <Outlet />
      <Link to="/history">History</Link>
    </AppProviders>
  )
  const router = createMemoryRouter(
    [
      {
        element: screens,
        children: [
          { path: '/', element: <p>Today screen</p> },
          { path: '/history', element: <p>History screen</p> },
          { path: '/routines/new', element: <RoutineEditor /> },
          { path: '/routines/:id', element: <RoutineEditor /> },
        ],
      },
    ],
    { initialEntries: directly ? [path] : ['/', path] },
  )
  render(<RouterProvider router={router} />)
  return { user: userEvent.setup(), router }
}

/** Opens a saved "Push" routine of these exercises. */
async function openSaved(...names: string[]) {
  const id = await repo.saveRoutine({ name: 'Push', exerciseIds: await ids(...names) })
  const view = await open(`/routines/${id}`)
  await screen.findByRole('textbox', { name: 'Routine name' })
  return { ...view, id }
}

const button = (name: string) => screen.getByRole('button', { name })
const nameField = () => screen.findByRole('textbox', { name: 'Routine name' })
const rows = () => screen.queryAllByRole('listitem').map((row) => row.textContent)
const dialog = () => screen.queryByRole('alertdialog')
const today = () => screen.findByText('Today screen')

async function pick(user: ReturnType<typeof userEvent.setup>, name: string) {
  await user.click(button('Add exercise'))
  await user.click(await screen.findByRole('button', { name }))
}

describe('a new routine', () => {
  it('is made of a name and exercises, in the order they were added', async () => {
    const { user } = await open('/routines/new')
    expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent('New routine')

    await user.type(await nameField(), ' Arms ')
    await pick(user, 'Hammer Curl')
    expect(button('Add exercise')).toHaveFocus()
    await pick(user, 'Dip')
    expect(rows()).toEqual(['Hammer Curl', 'Dip'])
    expect(await repo.listRoutines()).toEqual([])
    await user.click(button('Save routine'))

    await today()
    expect(await repo.listRoutines()).toEqual([
      { id: expect.any(Number), name: 'Arms', exerciseIds: await ids('Hammer Curl', 'Dip') },
    ])
    expect(dialog()).not.toBeInTheDocument()
  })

  it('offers no exercise twice, and says why one is missing', async () => {
    const { user } = await open('/routines/new')
    await nameField()
    await pick(user, 'Plank')

    await user.click(button('Add exercise'))
    expect(screen.queryByRole('button', { name: 'Plank' })).not.toBeInTheDocument()
    await user.type(screen.getByRole('searchbox'), 'plank')

    expect(screen.getByText('Already in this routine')).toBeInTheDocument()
  })

  it('can have an exercise created for it', async () => {
    const { user } = await open('/routines/new')
    await user.type(await nameField(), 'Legs')
    await user.click(button('Add exercise'))
    await user.type(screen.getByRole('searchbox'), 'Sled Push')
    await user.click(button('Add "Sled Push"'))
    await user.click(button('Save'))
    await waitFor(() => expect(rows()).toEqual(['Sled Push']))

    await user.click(button('Save routine'))

    await today()
    expect((await repo.listRoutines())[0].exerciseIds).toEqual(await ids('Sled Push'))
  })

  it('keeps what was chosen when the picker is cancelled', async () => {
    const { user } = await open('/routines/new')
    await nameField()
    await pick(user, 'Dip')
    await user.click(button('Add exercise'))

    await user.click(button('Cancel'))

    expect(rows()).toEqual(['Dip'])
    expect(button('Add exercise')).toHaveFocus()
  })

  it('needs an exercise, which is said by the button that adds one', async () => {
    const { user } = await open('/routines/new')
    await user.type(await nameField(), 'Legs')

    await user.click(button('Save routine'))

    expect(await screen.findByRole('alert')).toHaveTextContent('Add at least one exercise')
    expect(button('Add exercise')).toHaveFocus()
    expect(button('Add exercise')).toHaveAccessibleDescription('Add at least one exercise.')
    expect(await repo.listRoutines()).toEqual([])
    await pick(user, 'Dip')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it.each([
    ['  ', 'Enter a name'],
    ['PUSH', 'That routine already exists'],
  ])('called "%s" is refused by the field, until the name changes', async (name, message) => {
    await repo.saveRoutine({ name: 'Push', exerciseIds: await ids('Dip') })
    const { user } = await open('/routines/new')
    await user.type(await nameField(), name)
    await pick(user, 'Dip')

    await user.click(button('Save routine'))

    expect(await screen.findByRole('alert')).toHaveTextContent(message)
    const field = await nameField()
    expect(field).toHaveFocus()
    expect(field).toHaveAttribute('aria-invalid', 'true')
    expect(field).toHaveAccessibleDescription(message)
    expect(await repo.listRoutines()).toHaveLength(1)
    await user.type(field, 'x')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('says all that is missing at once', async () => {
    const { user } = await open('/routines/new')
    await nameField()

    await user.click(button('Save routine'))

    const alerts = (await screen.findAllByRole('alert')).map((alert) => alert.textContent)
    expect(alerts).toEqual(['Enter a name', 'Add at least one exercise.'])
    expect(await nameField()).toHaveFocus()
  })

  it('says so when it cannot be saved, and keeps it', async () => {
    vi.spyOn(repo, 'saveRoutine').mockRejectedValueOnce(new Error('full'))
    const { user } = await open('/routines/new')
    await user.type(await nameField(), 'Legs')
    await pick(user, 'Dip')

    await user.click(button('Save routine'))
    expect(await screen.findByRole('alert')).toHaveTextContent(
      "Couldn't save the routine. Please try again.",
    )
    expect(await nameField()).toHaveValue('Legs')

    await user.click(button('Save routine'))
    await today()
    expect(await repo.listRoutines()).toHaveLength(1)
  })

  it('is saved once on a double tap', async () => {
    const save = vi.spyOn(repo, 'saveRoutine')
    const { user } = await open('/routines/new')
    await user.type(await nameField(), 'Legs')
    await pick(user, 'Dip')

    tapAt(button('Save routine'), { time: 1000 })
    tapAt(button('Save routine'), { time: 1200 })

    await today()
    expect(save).toHaveBeenCalledOnce()
  })
})

describe('a saved routine', () => {
  it('opens with its name and exercises, and can be renamed', async () => {
    const { user, id } = await openSaved('Squat', 'Dip')
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Edit routine')
    expect(await nameField()).toHaveValue('Push')
    expect(rows()).toEqual(['Squat', 'Dip'])

    await user.clear(await nameField())
    await user.type(await nameField(), 'Heavy')
    await user.click(button('Save routine'))

    await today()
    expect(await repo.listRoutines()).toEqual([
      { id, name: 'Heavy', exerciseIds: await ids('Squat', 'Dip') },
    ])
  })

  it('is reordered, keeping the focus and saying where the exercise is now', async () => {
    const { user, id } = await openSaved('Squat', 'Dip', 'Plank')
    expect(button('Move Squat up')).toBeDisabled()
    expect(button('Move Plank down')).toBeDisabled()

    await user.click(button('Move Squat down'))
    expect(rows()).toEqual(['Dip', 'Squat', 'Plank'])
    expect(button('Move Squat down')).toHaveFocus()
    expect(screen.getByRole('status')).toHaveTextContent('Squat is now 2 of 3')

    // At the end, that button can't be pressed any more.
    await user.click(button('Move Squat down'))
    expect(rows()).toEqual(['Dip', 'Plank', 'Squat'])
    expect(button('Move Squat up')).toHaveFocus()

    await user.click(button('Move Plank up'))
    expect(rows()).toEqual(['Plank', 'Dip', 'Squat'])
    expect(button('Move Plank down')).toHaveFocus()

    await user.click(button('Save routine'))
    await today()
    expect((await repo.getRoutine(id))!.exerciseIds).toEqual(await ids('Plank', 'Dip', 'Squat'))
  })

  it('loses exercises, with the focus on the next one', async () => {
    const { user } = await openSaved('Squat', 'Dip', 'Plank')

    await user.click(button('Remove Dip'))
    expect(rows()).toEqual(['Squat', 'Plank'])
    expect(button('Remove Plank')).toHaveFocus()
    expect(screen.getByRole('status')).toHaveTextContent('Dip removed')

    await user.click(button('Remove Plank'))
    expect(button('Remove Squat')).toHaveFocus()

    await user.click(button('Remove Squat'))
    expect(button('Add exercise')).toHaveFocus()
    expect(screen.getByText('Add at least one exercise.')).toBeInTheDocument()
  })

  it('leaves out an exercise that no longer exists', async () => {
    const [dip] = await ids('Dip')
    const id = await db.routines.add({ name: 'Old', exerciseIds: [9999, dip, dip] })
    const { user } = await open(`/routines/${id}`)
    await nameField()

    expect(rows()).toEqual(['Dip'])
    // Nothing was changed here, so there is nothing to ask.
    await user.click(button('Back'))
    await today()
  })

  it('is deleted after a question, which leaves workouts alone', async () => {
    const { user, id } = await openSaved('Squat')
    const workout = await finishedWorkout([['Squat', 100, 5]])

    await user.click(button('Delete routine'))
    expect(await readDialog()).toHaveAccessibleName('Delete "Push"?')
    expect(dialog()).toHaveAccessibleDescription(
      "Your workouts stay as they are. This can't be undone.",
    )
    await user.click(button('Cancel'))
    expect(await repo.getRoutine(id)).toBeDefined()

    await user.click(button('Delete routine'))
    await readDialog()
    await user.click(within(dialog()!).getByRole('button', { name: 'Delete routine' }))

    await today()
    expect(await repo.getRoutine(id)).toBeUndefined()
    expect(await repo.getWorkoutSets(workout)).toHaveLength(1)
  })

  it('is deleted without a second question after changes', async () => {
    const { user } = await openSaved('Squat')
    await user.type(await nameField(), 'x')

    await user.click(button('Delete routine'))
    await readDialog()
    await user.click(within(dialog()!).getByRole('button', { name: 'Delete routine' }))

    await today()
    expect(dialog()).not.toBeInTheDocument()
  })

  it('says so when it cannot be deleted', async () => {
    vi.spyOn(repo, 'deleteRoutine').mockRejectedValue(new Error('broken'))
    const { user } = await openSaved('Squat')

    await user.click(button('Delete routine'))
    await readDialog()
    await user.click(within(dialog()!).getByRole('button', { name: 'Delete routine' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(
      "Couldn't delete the routine. Please try again.",
    )
  })
})

describe('a missing routine', () => {
  it.each(['/routines/9999', '/routines/nonsense', '/routines/1.5'])(
    'at %s is said to be so, with a way out',
    async (path) => {
      const { user } = await open(path, { directly: true })

      expect(await screen.findByText('Routine not found.')).toBeInTheDocument()
      await user.click(screen.getByRole('link', { name: 'Go to Today' }))

      await today()
    },
  )
})

describe('another tab', () => {
  it('that changes the routine updates it here, if nothing was changed here', async () => {
    const { id } = await openSaved('Squat')

    await repo.saveRoutine({ id, name: 'Pull', exerciseIds: await ids('Dip', 'Squat') })

    await waitFor(() => expect(rows()).toEqual(['Dip', 'Squat']))
    expect(await nameField()).toHaveValue('Pull')
  })

  it('that changes it leaves what was typed here, and says that saving replaces it', async () => {
    const { user, id } = await openSaved('Squat')
    await user.type(await nameField(), 'ups')

    await repo.saveRoutine({ id, name: 'Pull', exerciseIds: await ids('Dip') })

    expect(await screen.findByText(/changed somewhere else/)).toBeInTheDocument()
    expect(await nameField()).toHaveValue('Pushups')
    await user.click(button('Save routine'))
    await today()
    expect(await repo.getRoutine(id)).toEqual({
      id,
      name: 'Pushups',
      exerciseIds: await ids('Squat'),
    })
  })

  it('that deletes it is noticed', async () => {
    const { id } = await openSaved('Squat')

    await repo.deleteRoutine(id)

    expect(await screen.findByText('Routine not found.')).toBeInTheDocument()
  })

  it('that deletes it leaves changes made here, which can still be saved', async () => {
    const { user, id } = await openSaved('Squat')
    await user.type(await nameField(), 's')

    await repo.deleteRoutine(id)

    expect(await screen.findByText(/deleted somewhere else/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Delete routine' })).not.toBeInTheDocument()
    // Even once it is as it was, it is not stored any more.
    await user.type(await nameField(), '{Backspace}')
    expect(await nameField()).toHaveValue('Push')
    await user.click(button('Save routine'))
    await today()
    expect(await repo.listRoutines()).toMatchObject([{ name: 'Push' }])
  })
})

describe('leaving', () => {
  type View = Awaited<ReturnType<typeof open>>
  const ways: [string, (view: View) => unknown, string][] = [
    ['Back', ({ user }) => user.click(button('Back')), 'Today screen'],
    ['the nav bar', ({ user }) => user.click(screen.getByRole('link')), 'History screen'],
    ["the phone's back", ({ router }) => act(() => router.navigate(-1)), 'Today screen'],
  ]

  it.each(ways)('by %s asks when there are changes, and can be called off', async (_, leave, to) => {
    const view = await openSaved('Squat')
    await view.user.type(await nameField(), 'x')

    await leave(view)
    expect(await readDialog()).toHaveAccessibleName('Leave without saving?')
    expect(dialog()).toHaveAccessibleDescription('Your changes to this routine will be lost.')
    await view.user.click(button('Cancel'))

    await waitFor(() => expect(dialog()).not.toBeInTheDocument())
    expect(await nameField()).toHaveValue('Pushx')

    await leave(view)
    await readDialog()
    await view.user.click(button('Leave'))
    expect(await screen.findByText(to)).toBeInTheDocument()
    expect((await repo.getRoutine(view.id))!.name).toBe('Push')
  })

  it.each(ways)('by %s does not ask when there are none', async (_, leave, to) => {
    const view = await openSaved('Squat', 'Dip')
    await view.user.click(button('Move Squat down'))
    await pause()
    await view.user.click(button('Move Squat up'))

    await leave(view)

    expect(await screen.findByText(to)).toBeInTheDocument()
  })

  it('asks once, however often back is pressed', async () => {
    const view = await openSaved('Squat')
    await view.user.type(await nameField(), 'x')
    await act(() => view.router.navigate(-1))
    await readDialog()

    await act(() => view.router.navigate(-1))
    await view.user.click(button('Leave'))

    await today()
    expect(dialog()).not.toBeInTheDocument()
  })

  it('goes to Today when the editor was opened directly', async () => {
    const { user } = await open('/routines/new', { directly: true })
    await user.type(await nameField(), 'x')

    await user.click(button('Back'))
    await readDialog()
    await user.click(button('Leave'))

    await today()
  })

  it('has the browser ask before closing the page, only when there are changes', async () => {
    const { user } = await open('/routines/new')
    const field = await nameField()
    const close = () => window.dispatchEvent(new Event('beforeunload', { cancelable: true }))
    expect(close()).toBe(true)

    await user.type(field, 'x')
    expect(close()).toBe(false)

    await user.clear(field)
    expect(close()).toBe(true)
  })

  it('asks when a new exercise is half typed', async () => {
    const { user } = await openSaved('Squat')
    await user.click(button('Add exercise'))
    await user.type(screen.getByRole('searchbox'), 'Sled')
    await user.click(button('Add "Sled"'))

    await user.click(button('Back'))
    expect(await readDialog()).toHaveAccessibleName('Leave without saving?')
    await user.click(button('Cancel'))
    expect(screen.getByRole('textbox', { name: 'Exercise name' })).toHaveValue('Sled')

    // Given up, there is nothing to lose.
    await user.click(button('Cancel'))
    await user.click(button('Back'))
    await today()
  })

  it.each([
    ['Save routine', 'saveRoutine'],
    ['Delete routine', 'deleteRoutine'],
  ] as const)('while a slow "%s" works stays left', async (name, write) => {
    const { user } = await openSaved('Squat')
    let finish!: () => void
    vi.spyOn(repo, write).mockReturnValue(
      new Promise<never>((resolve) => (finish = resolve as () => void)),
    )
    await user.click(button(name))
    if (name === 'Delete routine') {
      await readDialog()
      await user.click(within(dialog()!).getByRole('button', { name }))
    }
    await waitFor(() => expect(button('Save routine')).toBeDisabled())
    expect(button('Delete routine')).toBeDisabled()

    await user.click(screen.getByRole('link', { name: 'History' }))
    await screen.findByText('History screen')
    await act(async () => finish())

    expect(screen.getByText('History screen')).toBeInTheDocument()
  })

  it('gives the button and the focus back when saving fails', async () => {
    const { user } = await openSaved('Squat')
    vi.spyOn(repo, 'saveRoutine').mockRejectedValue(new Error('full'))

    await user.click(button('Save routine'))

    await screen.findByRole('alert')
    expect(button('Save routine')).toBeEnabled()
    expect(button('Save routine')).toHaveFocus()
  })
})
