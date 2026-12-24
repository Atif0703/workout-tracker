import { useLiveQuery } from 'dexie-react-hooks'
import { ReadError } from './repo.ts'

/**
 * useLiveQuery, except that every failure is thrown as a ReadError, for the error boundary.
 * On its own, a live query says nothing when the database is closed, and just never loads.
 */
export function useRead<T>(read: () => Promise<T>, deps: unknown[] = []): T | undefined {
  return useLiveQuery(async () => {
    try {
      return await read()
    } catch (error) {
      throw new ReadError(error)
    }
  }, deps)
}
