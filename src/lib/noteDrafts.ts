/** What was typed as a note and is not known to be stored. */
export interface NoteDraft {
  text: string
  isSaving: boolean
  hasFailed: boolean
}

// By exercise. Kept in memory only, so that a note that could not be saved is still there on
// coming back to its screen.
export const noteDrafts = new Map<number, NoteDraft>()
