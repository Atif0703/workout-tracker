import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as repo from '../db/repo.ts'
import { finishedWorkout, resetDatabase } from '../test/data.ts'
import { Settings } from './Settings.tsx'
import { Workout } from './Workout.tsx'

let blobs: Blob[]
let names: string[]

beforeEach(async () => {
  await resetDatabase()
  vi.useFakeTimers({ toFake: ['Date'] })
  // Just after midnight here, so still the day before in UTC.
  vi.setSystemTime(new Date(2026, 11, 24, 0, 30))

  // jsdom has neither object URLs nor media queries.
  blobs = []
  names = []
  URL.createObjectURL = vi.fn((blob: Blob) => {
    blobs.push(blob)
    return 'blob:export'
  })
  URL.revokeObjectURL = vi.fn()
  vi.stubGlobal('matchMedia', () => ({ matches: false }))
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    names.push(this.download)
  })
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  Reflect.deleteProperty(URL, 'createObjectURL')
  Reflect.deleteProperty(URL, 'revokeObjectURL')
})

function renderSettings() {
  const view = render(<Settings />)
  return { ...view, user: userEvent.setup() }
}

const radio = (name: string) => screen.findByRole('radio', { name })
const exportButton = async () => {
  const button = await screen.findByRole('button', { name: 'Export CSV' })
  await waitFor(() => expect(button).toBeEnabled())
  return button
}

const bytes = (blob: Blob) =>
  new Promise<Uint8Array>((resolve) => {
    const reader = new FileReader()
    reader.onload = () => resolve(new Uint8Array(reader.result as ArrayBuffer))
    reader.readAsArrayBuffer(blob)
  })

describe('the weight unit', () => {
  it('is a labelled group, kg by default', async () => {
    renderSettings()

    expect(await radio('kg')).toBeChecked()
    expect(await radio('lb')).not.toBeChecked()
    expect(screen.getByRole('group', { name: 'Weight unit' })).toBeInTheDocument()
  })

  it('is saved as soon as it is picked', async () => {
    const { user, unmount } = renderSettings()

    await user.click(await radio('lb'))

    await waitFor(async () => expect(await repo.getUnit()).toBe('lb'))
    expect(await radio('lb')).toBeChecked()
    unmount()
    renderSettings()
    expect(await radio('lb')).toBeChecked()
  })

  it('changes displayed weights but not stored ones', async () => {
    const id = await finishedWorkout([['Squat', 100, 5]])
    const { user, unmount } = renderSettings()
    await user.click(await radio('lb'))
    await waitFor(async () => expect(await repo.getUnit()).toBe('lb'))
    unmount()

    render(
      <MemoryRouter initialEntries={[`/workout/${id}`]}>
        <Routes>
          <Route path="/workout/:id" element={<Workout />} />
        </Routes>
      </MemoryRouter>,
    )

    expect(await screen.findByRole('textbox', { name: 'Set 1 weight (lb)' })).toHaveValue('220.5')
    expect((await repo.getWorkoutSets(id))[0].weightKg).toBe(100)
  })

  it('says so when it cannot be saved', async () => {
    vi.spyOn(repo, 'setUnit').mockRejectedValue(new Error('full'))
    const { user } = renderSettings()

    await user.click(await radio('lb'))

    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't save")
    expect(await radio('kg')).toBeChecked()
  })
})

describe('export', () => {
  it('says where the data lives', () => {
    renderSettings()

    expect(screen.getByText(/stored only on this device.*export.*keep a copy/i)).toBeInTheDocument()
  })

  it("downloads a CSV named for today's local date, with a byte-order mark", async () => {
    await finishedWorkout([['Squat', 100, 5]])
    await repo.addExercise('Développé, "incliné"')
    await finishedWorkout([['Développé, "incliné"', 40, 8]])
    const { user } = renderSettings()

    await user.click(await exportButton())

    expect(names).toEqual(['workouts-2026-12-24.csv'])
    expect(blobs[0].type).toBe('text/csv;charset=utf-8')
    const data = await bytes(blobs[0])
    expect([...data.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf])
    expect(new TextDecoder().decode(data.slice(3))).toBe(
      [
        'date,start_time,exercise,set,weight_kg,reps',
        '2026-12-24,00:30:00,Squat,1,100,5',
        '2026-12-24,00:30:00,"Développé, ""incliné""",1,40,8',
      ].join('\r\n'),
    )
  })

  it('says there is nothing to export instead of making an empty file', async () => {
    await repo.startWorkout()
    const { user } = renderSettings()

    await user.click(await exportButton())

    expect(screen.getByRole('status')).toHaveTextContent('Nothing to export')
    expect(blobs).toEqual([])
  })

  it('says so when the data cannot be read', async () => {
    vi.spyOn(repo, 'exportRows').mockRejectedValue(new Error('broken'))
    const { user } = renderSettings()

    await user.click(await exportButton())

    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't export")
  })

  it('reads again after a failed read, so a second tap succeeds', async () => {
    await finishedWorkout([['Squat', 100, 5]])
    vi.spyOn(repo, 'exportRows').mockRejectedValueOnce(new Error('broken'))
    const { user } = renderSettings()
    await user.click(await exportButton())
    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't export")

    await waitFor(async () => {
      await user.click(await exportButton())
      expect(names).toEqual(['workouts-2026-12-24.csv'])
    })
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('says so when the file cannot be made, and clears that on success', async () => {
    await finishedWorkout([['Squat', 100, 5]])
    vi.mocked(URL.createObjectURL).mockImplementationOnce(() => {
      throw new Error('no memory')
    })
    const { user } = renderSettings()

    await user.click(await exportButton())
    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't export")
    await user.click(await exportButton())

    await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument())
    expect(names).toHaveLength(1)
  })
})
