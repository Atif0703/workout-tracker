import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { saveFile } from './saveFile.ts'

const file = new File(['a,b'], 'data.csv', { type: 'text/csv;charset=utf-8' })
const share = vi.fn<(data: ShareData) => Promise<void>>()
let downloads: { name: string; href: string }[]

/** jsdom has neither object URLs, sharing nor media queries. */
function stubBrowser({ standalone = false, canShare = true } = {}) {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: standalone && query === '(display-mode: standalone)',
  }))
  Object.assign(navigator, { share, canShare: () => canShare })
}

beforeEach(() => {
  vi.useFakeTimers()
  share.mockReset().mockResolvedValue()
  downloads = []
  URL.createObjectURL = vi.fn(() => 'blob:data')
  URL.revokeObjectURL = vi.fn()
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    downloads.push({ name: this.download, href: this.href })
  })
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  Reflect.deleteProperty(URL, 'createObjectURL')
  Reflect.deleteProperty(URL, 'revokeObjectURL')
  Reflect.deleteProperty(navigator, 'share')
  Reflect.deleteProperty(navigator, 'canShare')
})

describe('saveFile', () => {
  it('downloads in a browser tab, revoking the URL later', async () => {
    stubBrowser()

    await saveFile(file)

    expect(URL.createObjectURL).toHaveBeenCalledWith(file)
    expect(downloads).toEqual([{ name: 'data.csv', href: 'blob:data' }])
    expect(share).not.toHaveBeenCalled()
    expect(document.querySelector('a')).toBeNull()
    vi.runAllTimers()
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:data')
  })

  it('shares from an installed app', async () => {
    stubBrowser({ standalone: true })

    await saveFile(file)

    expect(share).toHaveBeenCalledWith({ files: [file] })
    expect(downloads).toEqual([])
  })

  it('downloads from an installed app that cannot share the file', async () => {
    stubBrowser({ standalone: true, canShare: false })

    await saveFile(file)

    expect(downloads).toHaveLength(1)
    expect(share).not.toHaveBeenCalled()
  })

  it('accepts a cancelled share', async () => {
    stubBrowser({ standalone: true })
    share.mockRejectedValue(new DOMException('cancelled', 'AbortError'))

    await expect(saveFile(file)).resolves.toBeUndefined()
    expect(downloads).toEqual([])
  })

  it.each([
    ['is refused', new DOMException('denied', 'NotAllowedError')],
    ['breaks', new TypeError('broken')],
  ])('downloads instead when sharing %s', async (_, error) => {
    stubBrowser({ standalone: true })
    share.mockRejectedValue(error)

    await saveFile(file)

    expect(downloads).toEqual([{ name: 'data.csv', href: 'blob:data' }])
  })
})
