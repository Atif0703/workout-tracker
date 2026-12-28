import { useLayoutEffect, useRef, useState } from 'react'

/** A write of a field. */
interface Write {
  /** The text it was typed as. Null once the text shown is not what this stores. */
  text: string | null
  /** The text that storing it gives. */
  stored: string
  value: number
  /** Whether it only puts back a number, unless another tab has stored one meanwhile. */
  isUndo?: boolean
}

/**
 * The text of one of a set's inputs. The input owns it: what is stored, given as `stored`, and
 * as the number `value`, only replaces it when that was changed elsewhere, as in another tab,
 * and then never while the input has the focus or holds something that is still to be saved.
 */
export function useSetField(stored: string, value: number) {
  const [text, setText] = useState(stored)
  const input = useRef<HTMLInputElement>(null)
  /** Whether the tap in progress is what gives the input the focus. */
  const isFocusingTap = useRef(false)
  const state = useRef({
    /**
     * The text known to match what is stored; null while a write is unsettled or has failed,
     * or when the text can't be stored.
     */
    saved: stored as string | null,
    /** The newest write, while unsettled. */
    pending: null as Write | null,
    /** The newest write, if it failed. */
    failed: null as Write | null,
    /** What this input has written and not yet seen come back, oldest first. */
    echoes: [] as string[],
    /** The latest that was stored. */
    seen: stored,
    seenValue: value,
    /** Whether that came from elsewhere and is not shown yet. */
    isNews: false,
    /** Whether the text shown came from elsewhere, and nothing was typed since. */
    showsNews: false,
    /** The number to be stored: the last written, or what came from elsewhere since. */
    held: value,
    /** The same when the edit in progress began: what a refused text goes back to. */
    before: value,
    /** The numbers written that may still be, or be seen, in the database. */
    written: [] as number[],
  })

  function showNews() {
    const field = state.current
    if (!field.isNews || field.saved === null || document.activeElement === input.current) return
    field.isNews = false
    field.showsNews = true
    field.saved = field.seen
    setText(field.seen)
  }

  // After every render, as what is stored can come back unchanged.
  useLayoutEffect(() => {
    const field = state.current
    const echo = field.echoes.indexOf(stored)
    if (stored !== field.seen) {
      field.seen = stored
      // An own write that comes back late still replaces an older one shown as news.
      field.isNews = echo === -1 || field.showsNews
      field.echoes.splice(0, echo + 1)
    } else if (!field.pending) {
      field.echoes.splice(0, echo + 1)
    }
    if (value !== field.seenValue) {
      field.seenValue = value
      if (!field.written.includes(value)) {
        field.before = value
        // An own number that is still to be stored replaces it.
        const write = field.pending ?? field.failed
        if (!write || write.isUndo) field.held = value
      }
    }
    // A failed write was repeated by someone else, and worked.
    if (field.failed?.stored === stored) {
      field.saved = field.failed.text
      field.failed = null
      field.isNews = false
    }
    showNews()
  })

  /** Whether this text is not known to be stored. */
  const isUnsaved = (value: string) => value !== state.current.saved

  /** Call when writing the field. Returns a function to call with whether that worked. */
  function startWrite(write: Write) {
    const field = state.current
    field.saved = null
    field.pending = write
    field.failed = null
    // What is written last stays.
    field.isNews = false
    field.showsNews = false
    field.echoes.push(write.stored)
    field.held = write.value
    field.written.push(write.value)

    return (worked: boolean) => {
      if (!worked) field.echoes = field.echoes.filter((echo) => echo !== write.stored)
      // A newer write may still be on its way.
      if (field.pending !== write) return
      field.pending = null
      if (worked) field.saved = write.text
      else field.failed = write
      showNews()
    }
  }

  /** From here on, a refused text goes back to what is held now. */
  function beginEdit() {
    const field = state.current
    field.before = field.held
    // Once the last write has been seen, none before it can be any more.
    const isSettled = !field.pending && !field.failed && field.seenValue === field.held
    if (isSettled) field.written = []
  }

  /** Call when the text shown can't be stored now, so that it counts as unsaved. */
  function markUnstored() {
    const field = state.current
    field.saved = null
    field.showsNews = false
    // A write on its way, or to be repeated, says nothing about this text.
    const write = field.pending ?? field.failed
    if (write) write.text = null
  }

  /** Call when leaving the field empty, with the text of the number that is held. */
  function showHeld(heldText: string) {
    const field = state.current
    // As good as anything stored elsewhere and seen here, which is held then.
    field.isNews = false
    // Not known to be stored while a write that should do that is unsettled or has failed.
    const write = field.pending ?? field.failed
    if (write) write.text = heldText
    else field.saved = heldText
    setText(heldText)
  }

  /** What to store to undo the edit in progress, or null if nothing of it was stored. */
  function getUndo(): { from: number[]; to: number } | null {
    const { held, before, failed, written, seenValue } = state.current
    if (held === before && !failed) return null
    // Any other number was stored elsewhere, and is left alone.
    return { from: [...written, seenValue], to: before }
  }

  return {
    text,
    setText,
    isUnsaved,
    startWrite,
    beginEdit,
    markUnstored,
    showHeld,
    getUndo,
    getHeld: () => state.current.held,
    getBefore: () => state.current.before,
    /** For the input. Focusing it selects its contents, so that typing replaces them. */
    inputProps: {
      ref: input,
      value: text,
      onFocus: () => input.current?.select(),
      onPointerDown: () => {
        isFocusingTap.current = document.activeElement !== input.current
      },
      // The rest of the tap that gave the focus would put the cursor where it landed.
      onClick: () => {
        if (isFocusingTap.current) input.current?.select()
        isFocusingTap.current = false
      },
      onBlur: showNews,
    },
  }
}
