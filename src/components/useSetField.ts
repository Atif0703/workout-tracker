import { useLayoutEffect, useRef, useState } from 'react'

/** A write of a field: the text it was typed as, and the text that storing it gives. */
interface Write {
  text: string
  stored: string
}

/**
 * The text of one of a set's inputs. The input owns it: what is stored, given as `stored`,
 * only replaces it when that was changed elsewhere, as in another tab, and then never while
 * the input has the focus or holds something that is still to be saved.
 */
export function useSetField(stored: string) {
  const [text, setText] = useState(stored)
  const input = useRef<HTMLInputElement>(null)
  /** Whether the tap in progress is what gives the input the focus. */
  const isFocusingTap = useRef(false)
  const state = useRef({
    /** The text known to match what is stored; null while a write is unsettled or has failed. */
    saved: stored as string | null,
    /** The newest write, while unsettled. */
    pending: null as Write | null,
    /** The newest write, if it failed. */
    failed: null as Write | null,
    /** What this input has written and not yet seen come back, oldest first. */
    echoes: [] as string[],
    /** The latest that was stored. */
    seen: stored,
    /** Whether that came from elsewhere and is not shown yet. */
    isNews: false,
  })

  function showNews() {
    const field = state.current
    if (!field.isNews || field.saved === null || document.activeElement === input.current) return
    field.isNews = false
    field.saved = field.seen
    setText(field.seen)
  }

  // After every render, as what is stored can come back unchanged.
  useLayoutEffect(() => {
    const field = state.current
    const echo = field.echoes.indexOf(stored)
    if (stored !== field.seen) {
      field.seen = stored
      field.isNews = echo === -1
    }
    field.echoes.splice(0, echo + 1)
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
    field.echoes.push(write.stored)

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

  return {
    text,
    setText,
    isUnsaved,
    startWrite,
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
