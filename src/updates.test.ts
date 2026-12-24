// @vitest-environment node
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { runInNewContext } from 'node:vm'
import { build } from 'vite'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

// What a new version does is decided by the files the build makes, so these run them.
let folder: string

beforeAll(async () => {
  folder = await mkdtemp(join(tmpdir(), 'workout-tracker-'))
  await build({ logLevel: 'silent', build: { outDir: folder, emptyOutDir: true } })
}, 120_000)

afterAll(() => rm(folder, { recursive: true, force: true }))

const read = (file: string) => readFile(join(folder, file), 'utf8')

/** Runs the built service worker, and returns it with what it listens for. */
async function startWorker() {
  const listeners = new Map<string, ((event: object) => void)[]>()
  const worker = {
    skipWaiting: vi.fn(),
    addEventListener: (type: string, listener: (event: object) => void) =>
      void listeners.set(type, [...(listeners.get(type) ?? []), listener]),
  }
  // The caching library, whose own calls don't matter here.
  const library = new Proxy({}, { get: () => function () {} })
  const define = (_: string[], run: (library: object) => void) => run(library)
  runInNewContext(await read('sw.js'), { self: { ...worker, define }, define })
  return { worker, listeners }
}

describe('a new version of the app', () => {
  // With some other settings, 'autoUpdate' makes it take over and reload every open page.
  it('is set not to update by itself', async () => {
    const VitePWA = vi.fn()
    vi.doMock('vite-plugin-pwa', () => ({ VitePWA }))

    await import('../vite.config.ts')

    expect(VitePWA).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ registerType: 'prompt' }),
    )
  })

  it('waits, rather than taking over from the one that is open', async () => {
    const { worker, listeners } = await startWorker()

    expect(worker.skipWaiting).not.toHaveBeenCalled()
    // Shows that the worker ran, and that only this message would make it take over.
    for (const listener of listeners.get('message')!) listener({ data: { type: 'SKIP_WAITING' } })
    expect(worker.skipWaiting).toHaveBeenCalledOnce()
  })

  it('is never told to take over, and never reloads the page', async () => {
    const scripts = (await readdir(folder, { recursive: true })).filter(
      (file) => file.endsWith('.js') && !file.startsWith('sw') && !file.startsWith('workbox-'),
    )
    expect(scripts).toContain('registerSW.js')

    for (const file of [...scripts, 'index.html']) {
      expect(await read(file), file).not.toMatch(/SKIP_WAITING|controllerchange|skipWaiting/)
    }
    expect(await read('registerSW.js')).not.toMatch(/reload/)
  })
})
