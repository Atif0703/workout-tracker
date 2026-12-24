import { useGoBack } from './useGoBack.ts'

/** Returns to the previous screen, or to `fallback` when this one was opened directly. */
export function BackButton({ fallback, disabled }: { fallback: string; disabled?: boolean }) {
  const goBack = useGoBack(fallback)

  return (
    <button type="button" className="back" disabled={disabled} onClick={goBack}>
      <span aria-hidden="true">‹ </span>Back
    </button>
  )
}
