import { trimNote } from '../lib/validate.ts'
import type { Exercise } from '../types.ts'
import * as repo from './repo.ts'
import type { StoredNote } from './repo.ts'

/** The note of an exercise as its field has it, next to what is stored. Never changed in place. */
export interface NoteEdit {
  exerciseId: number
  /** The exercise's. */
  name: string
  text: string
  /** The newest that is known of the database: from a read, or from a write here. */
  stored: StoredNote
  /** The stored note that the text started from. A write here that has worked is a new start. */
  base: string
  /** What writes here have put in the database, or tried to, that have not ended yet. */
  writing: string[]
  /** Whether the text was typed and is not known to be stored. */
  isUnsaved: boolean
  /** Whether the newest write failed. */
  hasFailed: boolean
}

// By exercise. Kept in memory only, and longer than the screen, so that a note that could not be
// saved is still there on coming back, and a write that ends after leaving can say so.
const edits = new Map<number, NoteEdit>()
const newestWrites = new Map<number, symbol>()
const listeners = new Set<() => void>()
/** For useSyncExternalStore: another number after every change. */
let version = 0

export const getNoteEdit = (exerciseId: number) => edits.get(exerciseId)
export const getNoteVersion = () => version

export function onNoteChange(listener: () => void) {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}

function notify() {
  version += 1
  for (const listener of listeners) listener()
}

export function clearNoteEdits() {
  edits.clear()
  newestWrites.clear()
  notify()
}

/** Whether another tab has stored a different note since this text was started. */
export const isConflict = ({ text, stored, base, writing, isUnsaved }: NoteEdit) =>
  isUnsaved &&
  stored.note !== base &&
  stored.note !== trimNote(text) &&
  !writing.includes(stored.note)

/** The notes that were not saved and that nothing is about to save. */
export const troubledNotes = () =>
  [...edits.values()].filter((edit) => edit.hasFailed || isConflict(edit))

function change(edit: NoteEdit, changes: Partial<NoteEdit>) {
  const next = { ...edit, ...changes }
  const { text, stored, writing } = next
  const isSame = trimNote(text) === stored.note
  if (isSame && writing.length === 0) next.isUnsaved = false
  if (!next.isUnsaved) {
    next.hasFailed = false
    next.base = stored.note
    // Where only outer spaces differ, the text stays as it was typed.
    if (!isSame) next.text = stored.note
  }
  edits.set(edit.exerciseId, next)
  notify()
}

/** Takes in what a read, begun at the moment `at`, has found. */
export function learnNote({ id, name, note = '' }: Exercise, at: number) {
  const edit = edits.get(id)
  if (!edit) {
    change(
      {
        exerciseId: id,
        name,
        text: note,
        stored: { note, at },
        base: note,
        writing: [],
        isUnsaved: false,
        hasFailed: false,
      },
      {},
    )
    return
  }
  if (at <= edit.stored.at) return
  change(edit, { stored: { note, at } })
  // The other tab took its change back, so there is nothing left to choose.
  const now = edits.get(id)!
  if (isConflict(edit) && now.isUnsaved && !isConflict(now)) void saveNote(id)
}

/** Stores the text, unless another tab has stored a different note since it was started. */
export async function saveNote(exerciseId: number) {
  const write = Symbol()
  newestWrites.set(exerciseId, write)
  let written: string | null = null
  let stored: StoredNote | undefined
  let failed = false
  try {
    stored = await repo.editExerciseNote(exerciseId, (note) => {
      // As they are now: the text may be newer than this write, and a write before it be done.
      const edit = edits.get(exerciseId)
      if (!edit?.isUnsaved) return null
      const mine = trimNote(edit.text)
      if (note !== edit.base && note !== mine && !edit.writing.includes(note)) return null
      written = mine
      edits.set(exerciseId, { ...edit, writing: [...edit.writing, mine] })
      return mine
    })
  } catch {
    failed = true
  }

  const edit = edits.get(exerciseId)
  if (!edit) return
  const writing = [...edit.writing]
  if (written !== null) writing.splice(writing.indexOf(written), 1)
  if (failed) {
    const isNewest = newestWrites.get(exerciseId) === write
    change(edit, { writing, hasFailed: edit.hasFailed || isNewest })
    return
  }
  const isDone = written !== null && writing.length === 0 && trimNote(edit.text) === written
  change(edit, {
    writing,
    hasFailed: false,
    isUnsaved: edit.isUnsaved && !isDone,
    base: written ?? edit.base,
    stored: stored && stored.at > edit.stored.at ? stored : edit.stored,
  })
}

/** Takes in what was typed, and stores it at once: the page may be closed any moment. */
export function typeNote(exerciseId: number, text: string) {
  change(edits.get(exerciseId)!, { text, isUnsaved: true })
  void saveNote(exerciseId)
}

/** Tries again to save what could not be saved. */
export function retryNote(exerciseId: number) {
  const edit = edits.get(exerciseId)
  if (edit?.hasFailed && !isConflict(edit)) void saveNote(exerciseId)
}

/** For leaving the screen of a note: tries once more, and only a new failure counts. */
export function leaveNote(exerciseId: number) {
  const edit = edits.get(exerciseId)
  if (!edit?.hasFailed || isConflict(edit)) return
  change(edit, { hasFailed: false })
  void saveNote(exerciseId)
}

/** Settles a conflict: replaces the other note, unless that has changed once more. */
export function keepMine(exerciseId: number) {
  const edit = edits.get(exerciseId)!
  change(edit, { base: edit.stored.note })
  void saveNote(exerciseId)
}

/** Settles a conflict by giving up the text. */
export const takeOther = (exerciseId: number) =>
  change(edits.get(exerciseId)!, { isUnsaved: false })
