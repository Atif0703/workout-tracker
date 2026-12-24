import { afterEach, describe, expect, it, vi } from 'vitest'
import { requestPersistentStorage } from './storage.ts'

afterEach(() => {
  vi.unstubAllGlobals()
})

const withStorage = (storage: unknown) => vi.stubGlobal('navigator', { storage })

describe('requestPersistentStorage', () => {
  it('asks the browser to keep the data', async () => {
    const persist = vi.fn().mockResolvedValue(true)
    withStorage({ persist })

    await requestPersistentStorage()

    expect(persist).toHaveBeenCalledOnce()
  })

  it.each([
    ['no storage manager', undefined],
    ['no persist method', {}],
    ['a refusal', { persist: () => Promise.resolve(false) }],
    ['a rejection', { persist: () => Promise.reject(new Error('denied')) }],
    [
      'a thrown error',
      {
        persist: () => {
          throw new Error('denied')
        },
      },
    ],
  ])('does not fail with %s', async (_, storage) => {
    withStorage(storage)

    await expect(requestPersistentStorage()).resolves.toBeUndefined()
  })
})
