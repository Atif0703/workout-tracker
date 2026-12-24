import { act } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { requestPersistentStorage } from './lib/storage.ts'

vi.mock('./lib/storage.ts', () => ({ requestPersistentStorage: vi.fn() }))
vi.mock('./App.tsx', () => ({ default: () => <p>The app</p> }))

it('asks the browser to keep the data, and shows the app', async () => {
  document.body.innerHTML = '<div id="root"></div>'

  await act(() => import('./main.tsx'))

  expect(requestPersistentStorage).toHaveBeenCalledOnce()
  expect(document.body).toHaveTextContent('The app')
})
