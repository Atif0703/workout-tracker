import { act, screen } from '@testing-library/react'

/** Longer than a dialog ignores taps for after it appears. */
const READING_TIME = 600

/** Waits for the open question as a person does, who reads it before answering. */
export async function readDialog() {
  const dialog = await screen.findByRole('alertdialog')
  await act(() => new Promise((resolve) => setTimeout(resolve, READING_TIME)))
  return dialog
}
