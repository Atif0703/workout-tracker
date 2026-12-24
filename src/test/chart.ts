import { vi } from 'vitest'

/**
 * jsdom does no layout, so Recharts would measure nothing and draw nothing. Gives
 * every element the size of a chart on a 375px phone. Undo with
 * vi.restoreAllMocks() and vi.unstubAllGlobals().
 */
export function stubChartSize() {
  vi.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(343)
  vi.spyOn(Element.prototype, 'clientHeight', 'get').mockReturnValue(220)
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  )
}
