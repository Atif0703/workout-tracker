import { afterEach, describe, expect, it, vi } from 'vitest'
import { reloadIfReachable } from './reload.ts'

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('reloadIfReachable', () => {
  it('reloads when the page can be fetched', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true }))
    const reload = vi.fn()

    await reloadIfReachable(reload)

    expect(reload).toHaveBeenCalledOnce()
  })

  it.each([
    ['the request fails', () => Promise.reject(new TypeError('offline'))],
    ['the server answers with an error', () => Promise.resolve({ ok: false })],
  ])('stays put when %s, so that the app is not lost', async (_, fetch) => {
    vi.stubGlobal('fetch', fetch)
    const reload = vi.fn()

    await reloadIfReachable(reload)

    expect(reload).not.toHaveBeenCalled()
  })
})
