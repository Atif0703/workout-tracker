import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { beforeEach, describe, expect, it } from 'vitest'
import * as repo from '../db/repo.ts'
import { exerciseId, resetDatabase } from '../test/data.ts'
import { Exercises } from './Exercises.tsx'

beforeEach(resetDatabase)

async function renderExercises() {
  const user = userEvent.setup()
  render(
    <MemoryRouter>
      <Exercises />
    </MemoryRouter>,
  )
  await screen.findByRole('link', { name: 'Squat' })
  return user
}

const search = () => screen.getByRole('searchbox', { name: 'Search exercises' })
const nameField = () => screen.getByRole('textbox', { name: 'Exercise name' })
const button = (name: string) => screen.getByRole('button', { name })
const links = () => screen.queryAllByRole('link').map((link) => link.textContent.trim())

describe('Exercises', () => {
  it('lists every exercise with a link to its page', async () => {
    await renderExercises()

    expect(screen.getAllByRole('link')).toHaveLength((await repo.listExercises()).length)
    expect(screen.getByRole('link', { name: 'Squat' })).toHaveAttribute(
      'href',
      `/exercises/${await exerciseId('Squat')}`,
    )
    expect(screen.queryByText('Custom')).not.toBeInTheDocument()
  })

  it('filters by the search text, ignoring case and outer spaces', async () => {
    const user = await renderExercises()

    await user.type(search(), '  sQuAt ')
    expect(links()).toEqual(['Front Squat', 'Squat'])

    await user.type(search(), 'zzz')
    expect(links()).toEqual([])
    expect(screen.getByText('No matching exercises.')).toBeInTheDocument()
  })

  it('adds a custom exercise, closes the form and labels it', async () => {
    const user = await renderExercises()

    await user.click(button('New exercise'))
    await user.type(nameField(), 'Sled Push{Enter}')

    const row = await screen.findByRole('link', { name: /Sled Push/ })
    expect(within(row).getByText('Custom')).toBeInTheDocument()
    expect(screen.queryByRole('textbox', { name: 'Exercise name' })).not.toBeInTheDocument()
  })

  it('keeps a search that shows the new exercise', async () => {
    const user = await renderExercises()
    await user.type(search(), 'Sled')

    await user.click(button('New exercise'))
    expect(nameField()).toHaveValue('Sled')
    await user.type(nameField(), ' Push{Enter}')

    expect(await screen.findByRole('link', { name: /Sled Push/ })).toBeInTheDocument()
    expect(search()).toHaveValue('Sled')
  })

  it('clears a search that would hide the new exercise', async () => {
    const user = await renderExercises()
    await user.type(search(), 'ben')

    await user.click(button('New exercise'))
    await user.clear(nameField())
    await user.type(nameField(), 'Sled Push{Enter}')

    expect(await screen.findByRole('link', { name: /Sled Push/ })).toBeInTheDocument()
    expect(search()).toHaveValue('')
  })

  it('shows an error for a duplicate', async () => {
    const user = await renderExercises()

    await user.click(button('New exercise'))
    await user.type(nameField(), 'squat{Enter}')

    expect(await screen.findByRole('alert')).toHaveTextContent('That exercise already exists')
    expect((await repo.listExercises()).filter((exercise) => exercise.custom)).toEqual([])
  })

  it('returns to the list with the search intact on Cancel', async () => {
    const user = await renderExercises()
    await user.type(search(), 'squat')

    await user.click(button('New exercise'))
    await user.click(button('Cancel'))

    expect(search()).toHaveValue('squat')
    expect(links()).toEqual(['Front Squat', 'Squat'])
  })
})
