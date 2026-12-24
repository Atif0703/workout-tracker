import { useGoBack } from './useGoBack.ts'

/** Returns to the previous screen, or to `fallback` when this one was opened directly. */
export function BackButton({ fallback }: { fallback: string }) {
  const goBack = useGoBack(fallback)

  return (
    <button type="button" className="back" onClick={goBack}>
      <span aria-hidden="true">‹ </span>Back
    </button>
  )
}
