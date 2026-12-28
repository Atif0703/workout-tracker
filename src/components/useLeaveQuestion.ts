import { useCallback, useEffect, useLayoutEffect, useRef } from 'react'
import { useBeforeUnload, useBlocker } from 'react-router'
import { useConfirm } from './useConfirm.ts'

/**
 * While there are unsaved changes, asks before going to another screen of the app, also with
 * the browser's or phone's back. Closing the page itself is asked about by the browser, where
 * it does that. Changing the address by hand is not covered: the router can't hold that up.
 * Returns a function that lets the next navigation through without a question.
 */
export function useLeaveQuestion(hasChanges: boolean, description: string) {
  const confirm = useConfirm()
  // Set at once, unlike state, so that it counts for a navigation right after.
  const isAllowed = useRef(false)
  const blocker = useBlocker(
    useCallback(() => hasChanges && !isAllowed.current, [hasChanges]),
  )
  // Pressing back again while the question is open gives a new one, which is then to be used.
  const latest = useRef(blocker)
  useLayoutEffect(() => {
    latest.current = blocker
  })

  const isBlocked = blocker.state === 'blocked'
  useEffect(() => {
    if (!isBlocked) return
    let isCurrent = true
    const question = {
      title: 'Leave without saving?',
      description,
      confirmLabel: 'Leave',
      destructive: true,
    }
    void confirm(question).then((leaves) => {
      const blocked = latest.current
      if (!isCurrent || blocked.state !== 'blocked') return
      if (leaves) blocked.proceed()
      else blocked.reset()
    })
    return () => {
      isCurrent = false
    }
  }, [isBlocked, description, confirm])

  useBeforeUnload(
    useCallback(
      (event) => {
        if (hasChanges) event.preventDefault()
      },
      [hasChanges],
    ),
  )

  return useCallback(() => {
    isAllowed.current = true
  }, [])
}
