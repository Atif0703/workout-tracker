import { useCallback, useRef, useState, type ReactNode } from 'react'
import { focusTitle, isFocusLost } from '../lib/focus.ts'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from './ui/alert-dialog.tsx'
import { ConfirmContext, type ConfirmOptions, type Question } from './useConfirm.ts'

interface Request {
  id: number
  options: ConfirmOptions
  settle: (confirmed: boolean) => void
}

/** Shows the questions asked with useConfirm below it, one at a time. */
export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [requests, setRequests] = useState<Request[]>([])
  const lastId = useRef(0)
  /** How many questions are not answered yet: state would lag behind. */
  const unanswered = useRef(0)
  /** What had the focus before the first of the current questions. */
  const opener = useRef<Element | null>(null)

  const ask = useCallback((options: ConfirmOptions): Question => {
    if (unanswered.current === 0) opener.current = document.activeElement
    unanswered.current += 1

    const id = ++lastId.current
    let withdraw = () => {}
    const answer = new Promise<boolean>((resolve) => {
      let settled = false
      const settle = (confirmed: boolean) => {
        if (settled) return
        settled = true
        unanswered.current -= 1
        setRequests((current) => current.filter((request) => request.id !== id))
        resolve(confirmed)
      }
      withdraw = () => settle(false)
      setRequests((current) => [...current, { id, options, settle }])
    })
    return { answer, withdraw }
  }, [])

  function returnFocus(event: Event) {
    event.preventDefault()
    // The next question, or whatever acted on the answer, may have taken it.
    if (!isFocusLost()) return
    if (opener.current instanceof HTMLElement) opener.current.focus({ preventScroll: true })
    if (isFocusLost()) focusTitle()
  }

  const [request] = requests

  return (
    <ConfirmContext value={ask}>
      {children}
      {request && (
        // Keyed, so that the next question starts afresh with the focus on Cancel.
        <AlertDialog key={request.id} open onOpenChange={() => request.settle(false)}>
          <AlertDialogContent onCloseAutoFocus={returnFocus}>
            <AlertDialogHeader>
              <AlertDialogTitle>{request.options.title}</AlertDialogTitle>
              {request.options.description && (
                <AlertDialogDescription>{request.options.description}</AlertDialogDescription>
              )}
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction
                variant={request.options.destructive ? 'destructive' : 'default'}
                // Runs before the dialog closes, which would answer false.
                onClick={() => request.settle(true)}
              >
                {request.options.confirmLabel}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      )}
    </ConfirmContext>
  )
}
