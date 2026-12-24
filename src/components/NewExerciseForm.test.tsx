import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { ExerciseNameError } from '../db/repo.ts'
import { NewExerciseForm } from './NewExerciseForm.tsx'

function renderForm(onSave = vi.fn(async (_name: string) => {}), initialName = '') {
  const onCancel = vi.fn()
  render(<NewExerciseForm initialName={initialName} onSave={onSave} onCancel={onCancel} />)
  return { onSave, onCancel, user: userEvent.setup() }
}

const field = () => screen.getByRole('textbox', { name: 'Exercise name' })
const save = () => screen.getByRole('button', { name: 'Save' })

describe('NewExerciseForm', () => {
  it('has a focused field holding the initial name', () => {
    renderForm(undefined, 'Sled')

    expect(field()).toHaveValue('Sled')
    expect(field()).toHaveFocus()
  })

  it('saves the typed name with the Save button', async () => {
    const { onSave, user } = renderForm()

    await user.type(field(), 'Sled Push')
    await user.click(save())

    expect(onSave).toHaveBeenCalledExactlyOnceWith('Sled Push')
  })

  it('saves with Enter', async () => {
    const { onSave, user } = renderForm()

    await user.type(field(), 'Sled Push{Enter}')

    expect(onSave).toHaveBeenCalledExactlyOnceWith('Sled Push')
  })

  it('saves once when submitted twice before the first save ends', () => {
    const onSave = vi.fn(() => new Promise<void>(() => {}))
    renderForm(onSave, 'Sled')

    fireEvent.submit(field())
    fireEvent.submit(field())

    expect(onSave).toHaveBeenCalledOnce()
  })

  it('shows a name error, keeps the text and clears the message on edit', async () => {
    const onSave = vi.fn(async () => {
      throw new ExerciseNameError('That exercise already exists')
    })
    const { user } = renderForm(onSave, 'Squat')

    await user.click(save())

    expect(await screen.findByRole('alert')).toHaveTextContent('That exercise already exists')
    expect(field()).toHaveValue('Squat')
    expect(field()).toHaveAttribute('aria-invalid', 'true')
    expect(field()).toHaveAccessibleDescription('That exercise already exists')

    await user.type(field(), 's')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(field()).not.toHaveAttribute('aria-invalid', 'true')
  })

  it('shows a generic message for other failures, and can try again', async () => {
    const onSave = vi.fn(async () => {
      throw new Error('QuotaExceededError: internal detail')
    })
    const { user } = renderForm(onSave, 'Sled')

    await user.click(save())

    expect(await screen.findByRole('alert')).toHaveTextContent(
      "Couldn't save the exercise. Please try again.",
    )
    await waitFor(() => expect(save()).toBeEnabled())
    await user.click(save())
    expect(onSave).toHaveBeenCalledTimes(2)
  })

  it('cancels without saving', async () => {
    const { onSave, onCancel, user } = renderForm(undefined, 'Sled')

    await user.click(screen.getByRole('button', { name: 'Cancel' }))

    expect(onCancel).toHaveBeenCalledOnce()
    expect(onSave).not.toHaveBeenCalled()
  })
})
