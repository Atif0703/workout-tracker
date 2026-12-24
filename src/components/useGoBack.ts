import { useLocation, useNavigate } from 'react-router'

/** Goes to the previous screen, or to `fallback` when this one was opened directly. */
export function useGoBack(fallback: string) {
  const navigate = useNavigate()
  // The router gives the first page of a visit this key: there is nothing to go back to.
  const openedDirectly = useLocation().key === 'default'

  return () => void (openedDirectly ? navigate(fallback, { replace: true }) : navigate(-1))
}
