import { useCallback, useEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { DOUBLE_TAP_TIME, isSamePlace, toTap, type Tap } from '../lib/doubleTap.ts'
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
import { useIgnoreDoubleTap } from './useIgnoreDoubleTap.ts'

// How long, in ms, a new question can't be confirmed. The button may appear under a finger
// that is double-tapping, which would answer before the question was seen.
const READING_TIME = DOUBLE_TAP_TIME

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
  const lastTap = useRef<Tap | null>(null)

  useEffect(() => {
    const record = (event: MouseEvent) => {
      lastTap.current = toTap(event)
    }
    document.addEventListener('click', record, true)
    return () => document.removeEventListener('click', record, true)
  }, [])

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
        <QuestionDialog
          key={request.id}
          request={request}
          openedBy={lastTap}
          onCloseAutoFocus={returnFocus}
        />
      )}
    </ConfirmContext>
  )
}

interface QuestionDialogProps {
  request: Request
  openedBy: RefObject<Tap | null>
  onCloseAutoFocus: (event: Event) => void
}

function QuestionDialog({ request, openedBy, onCloseAutoFocus }: QuestionDialogProps) {
  const { options, settle } = request
  const ignoreDoubleTap = useIgnoreDoubleTap()
  // When the question could first be seen; null until then.
  const shownAt = useRef<number | null>(null)
  const openingTap = useRef<Tap | null>(null)

  useEffect(() => {
    openingTap.current = openedBy.current
    // The second frame starts once the first, with the dialog in it, has been drawn.
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => {
        shownAt.current = performance.now()
      })
    })
    return () => cancelAnimationFrame(frame)
  }, [openedBy])

  // By when the tap was made, not when it is handled: a busy app may get to it much later.
  const isTooSoon = (event: Event) =>
    shownAt.current === null || event.timeStamp - shownAt.current < READING_TIME

  /** Whether a tap is where the one that led to the question was: likely a double tap. */
  const repeatsOpeningTap = (event: MouseEvent) => isSamePlace(toTap(event), openingTap.current)

  return (
    <AlertDialog open onOpenChange={() => settle(false)}>
      <AlertDialogContent
        onCloseAutoFocus={onCloseAutoFocus}
        onKeyDown={(event) => {
          // A key still held from before would press whichever button has the focus.
          if (event.repeat && event.key === 'Enter') event.preventDefault()
        }}
      >
        <AlertDialogHeader>
          <AlertDialogTitle>{options.title}</AlertDialogTitle>
          {options.description && (
            <AlertDialogDescription>{options.description}</AlertDialogDescription>
          )}
        </AlertDialogHeader>
        <AlertDialogFooter>
          {/* Preventing a click's default keeps the dialog open. */}
          <AlertDialogCancel
            onClick={(event) => {
              if (isTooSoon(event.nativeEvent) && repeatsOpeningTap(event.nativeEvent)) event.preventDefault()
              // The dialog closes, and what is behind it must not take a second tap.
              else ignoreDoubleTap(event.nativeEvent)
            }}
          >
            Cancel
          </AlertDialogCancel>
          <AlertDialogAction
            variant={options.destructive ? 'destructive' : 'default'}
            onClick={(event) => {
              if (isTooSoon(event.nativeEvent)) {
                event.preventDefault()
                return
              }
              ignoreDoubleTap(event.nativeEvent)
              // Before the dialog closes, which would answer false.
              settle(true)
            }}
          >
            {options.confirmLabel}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
