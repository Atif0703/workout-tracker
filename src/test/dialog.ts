import { screen } from '@testing-library/react'
import { pause } from './tap.ts'

/** Waits for the open question as a person does, who reads it before answering. */
export async function readDialog() {
  const dialog = await screen.findByRole('alertdialog')
  // A dialog ignores taps for a while after it appears.
  await pause()
  return dialog
}
