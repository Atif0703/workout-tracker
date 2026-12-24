import { useEffect, useState } from 'react'
import * as repo from '../db/repo.ts'

/** Opens the database at once, and again for each new `attempt`. Throws if that fails. */
export function OpenDatabase({ attempt }: { attempt: string }) {
  const [failure, setFailure] = useState<{ error: unknown } | null>(null)

  useEffect(() => {
    let current = true
    repo.openDatabase().catch((error: unknown) => {
      if (current) setFailure({ error })
    })
    return () => {
      current = false
    }
  }, [attempt])

  if (failure) throw failure.error
  return null
}
