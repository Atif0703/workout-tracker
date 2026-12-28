import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as repo from '../db/repo.ts'
import { backupFile, parseBackup } from '../lib/backup.ts'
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

    // The screen follows what is stored, so by the time it shows lb that is saved. The other
    // way around, it may not have read it yet.
    await waitFor(async () => expect(await radio('lb')).toBeChecked())
    expect(await repo.getUnit()).toBe('lb')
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

  it('no longer says so once there is something', async () => {
    const { user } = renderSettings()
    await user.click(await exportButton())
    expect(screen.getByRole('status')).toHaveTextContent('Nothing to export')

    await finishedWorkout([['Squat', 100, 5]])

    await waitFor(() => expect(screen.queryByRole('status')).not.toBeInTheDocument())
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

describe('backup', () => {
  const saveButton = async () => {
    const button = await screen.findByRole('button', { name: 'Save a backup' })
    await waitFor(() => expect(button).toBeEnabled())
    return button
  }
  const restoreInput = () => screen.getByLabelText('Restore a backup')

  /** A file with one workout more than the database, which then has `kept` workouts. */
  async function backupOf(kept: number) {
    for (let i = 0; i <= kept; i++) {
      vi.setSystemTime(new Date(2026, 11, 20 + i))
      await finishedWorkout([['Squat', 100, 5]])
    }
    const text = JSON.stringify(await repo.createBackup())
    await repo.deleteWorkout((await repo.listFinishedWorkouts())[0].id)
    return new File([text], 'backup.json', { type: 'application/json' })
  }

  it('is saved as a file that can be read back', async () => {
    await finishedWorkout([['Squat', 100, 5]])
    const { user } = renderSettings()

    await user.click(await saveButton())

    expect(names).toEqual(['workout-tracker-backup-2026-12-24.json'])
    const backup = parseBackup(new TextDecoder().decode(await bytes(blobs[0])))
    expect(backup).toEqual({ ...(await repo.createBackup()), savedAt: Date.now() })
    expect(backup.workouts).toHaveLength(1)
  })

  it('says there is nothing to save instead of making an empty file', async () => {
    await repo.startWorkout()
    const { user } = renderSettings()

    await user.click(await saveButton())

    expect(screen.getByRole('status')).toHaveTextContent('Nothing to back up yet')
    expect(blobs).toEqual([])
  })

  it('no longer says so once there is something', async () => {
    const { user } = renderSettings()
    await user.click(await saveButton())
    expect(screen.getByRole('status')).toHaveTextContent('Nothing to back up yet')

    await repo.addExercise('Sled Push')

    await waitFor(() => expect(screen.queryByRole('status')).not.toBeInTheDocument())
  })

  it('says so when the data cannot be read, and reads it again for the next tap', async () => {
    await finishedWorkout([['Squat', 100, 5]])
    vi.spyOn(repo, 'createBackup').mockRejectedValueOnce(new Error('broken'))
    const { user } = renderSettings()

    await user.click(await saveButton())
    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't save a backup")

    await waitFor(async () => {
      await user.click(await saveButton())
      expect(names).toHaveLength(1)
    })
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('says what restoring does, and leaves out', () => {
    renderSettings()

    expect(screen.getByText(/restoring only adds/i)).toHaveTextContent(
      'It has only the confirmed sets of finished workouts',
    )
  })

  it('is restored, saying what was added, and again from the same file', async () => {
    const file = await backupOf(2)
    const { user } = renderSettings()

    await user.upload(restoreInput(), file)
    expect(await screen.findByRole('status')).toHaveTextContent(
      'Added 1 workout. 2 workouts were already here.',
    )
    expect(await repo.listFinishedWorkouts()).toHaveLength(3)

    await waitFor(() => expect(restoreInput()).toBeEnabled())
    expect(restoreInput()).toHaveValue('')
    await user.upload(restoreInput(), file)
    await waitFor(() =>
      expect(screen.getByRole('status')).toHaveTextContent(
        'There was nothing new in the backup.',
      ),
    )
  })

  it('says so when only a routine was added', async () => {
    const { user } = renderSettings()
    const saved = await repo.createBackup()
    const exercises = [{ name: 'Squat', custom: false }]
    const routines = [{ name: 'Push day', exercises: ['Squat'] }]

    await user.upload(restoreInput(), backupFile({ ...saved, savedAt: 1, exercises, routines }))

    expect((await screen.findByRole('status')).textContent).toBe('Added 1 routine.')
  })

  const NONE = { added: 0, skipped: 0, lowered: 0, exercises: 0, routines: 0, notes: 0 }

  it.each([
    [{ added: 12 }, 'Added 12 workouts.'],
    [{ added: 2, skipped: 1 }, 'Added 2 workouts. 1 workout was already here.'],
    [{ routines: 1 }, 'Added 1 routine.'],
    [{ skipped: 3, routines: 2, notes: 1 }, 'Added 2 routines and 1 note. 3 workouts were already here.'],
    [
      { added: 1, exercises: 1, routines: 1, notes: 2 },
      'Added 1 workout, 1 exercise, 1 routine and 2 notes.',
    ],
    [{ exercises: 2 }, 'Added 2 exercises.'],
    [{}, 'There was nothing new in the backup.'],
    [{ skipped: 3 }, 'There was nothing new in the backup.'],
    [
      { added: 1, lowered: 2 },
      'Added 1 workout. 2 sets were over 9999 and were lowered to it.',
    ],
    [
      { added: 2, skipped: 3, lowered: 1 },
      'Added 2 workouts. 3 workouts were already here. 1 set was over 9999 and was lowered to it.',
    ],
  ])('words %j as "%s"', async (result, message) => {
    const file = await backupOf(0)
    vi.spyOn(repo, 'restoreBackup').mockResolvedValue({ ...NONE, ...result })
    const { user } = renderSettings()

    await user.upload(restoreInput(), file)

    expect((await screen.findByRole('status')).textContent).toBe(message)
  })

  it('cannot be started twice, and gives the focus back', async () => {
    const file = await backupOf(0)
    let finish!: (result: Awaited<ReturnType<typeof repo.restoreBackup>>) => void
    const restore = vi
      .spyOn(repo, 'restoreBackup')
      .mockReturnValue(new Promise((resolve) => (finish = resolve)))
    const { user } = renderSettings()

    await user.upload(restoreInput(), file)
    await waitFor(() => expect(restore).toHaveBeenCalledOnce())
    expect(restoreInput()).toBeDisabled()
    for (const name of ['Save a backup', 'Export CSV']) {
      expect(screen.getByRole('button', { name })).toBeDisabled()
    }

    finish({ ...NONE, added: 1 })
    await waitFor(() => expect(restoreInput()).toBeEnabled())
    expect(restoreInput()).toHaveFocus()
  })

  it('is refused with the reason when the file is no good, changing nothing', async () => {
    const { user } = renderSettings()

    await user.upload(restoreInput(), new File(['<b>hello</b>'], 'notes.txt'))

    expect(await screen.findByRole('alert')).toHaveTextContent(
      "This isn't a Workout Tracker backup file.",
    )
    expect(await repo.listFinishedWorkouts()).toEqual([])
    await waitFor(() => expect(restoreInput()).toBeEnabled())
    expect(restoreInput()).toHaveValue('')
  })

  it('says nothing was changed when restoring fails, and clears that on success', async () => {
    const file = await backupOf(0)
    vi.spyOn(repo, 'restoreBackup').mockRejectedValueOnce(new Error('full'))
    const { user } = renderSettings()

    await user.upload(restoreInput(), file)
    expect(await screen.findByRole('alert')).toHaveTextContent(
      "Couldn't restore the backup. Nothing was changed. Please try again.",
    )

    await waitFor(() => expect(restoreInput()).toBeEnabled())
    await user.upload(restoreInput(), file)
    expect(await screen.findByRole('status')).toHaveTextContent('Added 1 workout.')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })
})

describe('while a file is being handed over', () => {
  const ACTIONS = ['Save a backup', 'Export CSV']
  const enabledButton = async (name: string) => {
    const button = await screen.findByRole('button', { name })
    await waitFor(() => expect(button).toBeEnabled())
    return button
  }

  it.each(ACTIONS)('by "%s", nothing else can be done, and the focus comes back', async (name) => {
    await finishedWorkout([['Squat', 100, 5]])
    let finish!: () => void
    const share = vi.fn(() => new Promise<void>((resolve) => (finish = resolve)))
    vi.stubGlobal('matchMedia', () => ({ matches: true }))
    Object.assign(navigator, { canShare: () => true, share })
    try {
      const { user } = renderSettings()
      await user.click(await enabledButton(name))

      for (const action of ACTIONS) {
        expect(screen.getByRole('button', { name: action })).toBeDisabled()
      }
      expect(screen.getByLabelText('Restore a backup')).toBeDisabled()
      expect(await radio('kg')).toBeDisabled()
      await user.click(screen.getByRole('button', { name }))
      expect(share).toHaveBeenCalledOnce()

      finish()
      expect(await enabledButton(name)).toHaveFocus()
      expect(await radio('kg')).toBeEnabled()
    } finally {
      Reflect.deleteProperty(navigator, 'canShare')
      Reflect.deleteProperty(navigator, 'share')
    }
  })

  it.each(ACTIONS)('a double tap on "%s" downloads once', async (name) => {
    await finishedWorkout([['Squat', 100, 5]])
    const { user } = renderSettings()
    const button = await enabledButton(name)

    await user.click(button)
    // By now the download has begun, and the second tap of a double tap lands.
    await act(() => new Promise((resolve) => setTimeout(resolve, 150)))
    await user.click(button)

    expect(names).toHaveLength(1)
    await user.click(await enabledButton(name))
    expect(names).toHaveLength(2)
  })
})
