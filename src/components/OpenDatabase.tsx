import { useEffect, useState } from 'react'
import * as repo from '../db/repo.ts'

/**
 * Opens the database at once, and again for each new `attempt`. Throws if that fails, and
 * says so while an older version of the app, open elsewhere, holds it up.
 */
export function OpenDatabase({ attempt }: { attempt: string }) {
  const [failure, setFailure] = useState<{ error: unknown } | null>(null)

  const [blocked, setBlocked] = useState(false)

  useEffect(() => {
    let current = true
    const stopListening = repo.onOpenBlocked(() => setBlocked(true))
    repo.openDatabase().then(
      () => {
        if (current) setBlocked(false)
      },
      (error: unknown) => {
        if (current) setFailure({ error })
      },
    )
    return () => {
      current = false
      stopListening()
    }
  }, [attempt])

  if (failure) throw failure.error
  if (!blocked) return null
  return (
    <p role="alert" className="mb-4">
      The app is being updated. Close the other tabs or windows of this app to go on.
    </p>
  )
}
