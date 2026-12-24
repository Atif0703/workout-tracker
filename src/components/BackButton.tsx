import { useLocation, useNavigate } from 'react-router'

/** Returns to the previous screen, or to `fallback` when this one was opened directly. */
export function BackButton({ fallback }: { fallback: string }) {
  const navigate = useNavigate()
  // The router gives the first page of a visit this key: there is nothing to go back to.
  const openedDirectly = useLocation().key === 'default'

  return (
    <button
      type="button"
      className="back"
      onClick={() => void (openedDirectly ? navigate(fallback, { replace: true }) : navigate(-1))}
    >
      <span aria-hidden="true">‹ </span>Back
    </button>
  )
}
