import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AppProviders } from '../components/AppProviders.tsx'
import * as repo from '../db/repo.ts'
import { exerciseId, resetDatabase } from '../test/data.ts'
import { Workout } from './Workout.tsx'

type Name = 'weight' | 'reps'

beforeEach(resetDatabase)
afterEach(() => {
  vi.restoreAllMocks()
  for (const frame of document.querySelectorAll('iframe')) frame.remove()
})

/** The workout in a document of its own, which has its own focus, as a tab has. */
async function openTab(id: number) {
  const frame = document.body.appendChild(document.createElement('iframe'))
  const page = frame.contentDocument!
  const container = page.body.appendChild(page.createElement('div'))
  render(
    <MemoryRouter initialEntries={[`/workout/${id}`]}>
      <AppProviders>
        <Routes>
          <Route path="/" element={<p>Today screen</p>} />
          <Route path="/workout/:id" element={<Workout />} />
        </Routes>
      </AppProviders>
    </MemoryRouter>,
    { container, baseElement: page.body },
  )
  const tab = within(page.body)
  await tab.findByLabelText('Set 1 reps')
  const field = (name: Name) =>
    tab.getByLabelText(name === 'weight' ? 'Set 1 weight (kg)' : 'Set 1 reps') as HTMLInputElement

  const enter = (name: Name) => act(() => field(name).focus())
  /** Replaces the text of the field with the focus, a character at a time. */
  const type = (name: Name, text: string) => {
    for (let end = 1; end <= text.length; end++) {
      fireEvent.input(field(name), { target: { value: text.slice(0, end) } })
    }
  }
  return {
    field,
    enter,
    type,
    empty: (name: Name) => fireEvent.input(field(name), { target: { value: '' } }),
    leave: () => act(() => (page.activeElement as HTMLElement | null)?.blur()),
    hasError: () => tab.queryByText(/^Couldn't save your last change/) !== null,
    shown: () => [field('weight').value, field('reps').value],
    hasFocus: (name: Name) => page.activeElement === field(name),
    confirm: () =>
      fireEvent.click(tab.getByRole('button', { name: /^(Confirm|Undo) set 1$/, hidden: true })),
    findUndo: () => tab.findByRole('button', { name: 'Undo set 1', hidden: true }),
  }
}

/** A workout with one squat set, blank unless given numbers. */
async function oneSet(numbers?: { weightKg: number; reps: number; done?: boolean }) {
  const id = await repo.startWorkout()
  const setId = await repo.addSet(id, await exerciseId('Squat'))
  if (numbers) await repo.updateSet(setId, numbers)
  const stored = async () => (await repo.getWorkoutSets(id))[0]
  return { id, setId, stored }
}

const settle = (ms = 40) => act(() => new Promise((resolve) => setTimeout(resolve, ms)))

describe('the same set in two tabs', () => {
  it('shows a number of the other tab that this one stored on the way to its own', async () => {
    const { id, stored } = await oneSet({ weightKg: 60, reps: 5 })
    const a = await openTab(id)
    const b = await openTab(id)
    a.enter('reps')
    a.type('reps', '80')
    a.leave()
    await settle()
    b.enter('reps')
    b.type('reps', '8')
    b.leave()
    await waitFor(() => expect(a.shown()).toEqual(['60', '8']))

    a.enter('reps')
    a.empty('reps')
    a.leave()

    expect(a.shown()).toEqual(['60', '8'])
    await settle()
    expect(a.shown()).toEqual(['60', '8'])
    expect(await stored()).toMatchObject({ weightKg: 60, reps: 8 })
  })

  it('goes back to a number of the other tab that this one stored too', async () => {
    const { id, stored } = await oneSet({ weightKg: 60, reps: 5 })
    const a = await openTab(id)
    const b = await openTab(id)
    a.enter('weight')
    a.type('weight', '100')
    await settle()
    b.enter('weight')
    b.type('weight', '10')
    await settle()

    a.type('weight', '12345')
    await settle()

    expect(await stored()).toMatchObject({ weightKg: 10, reps: 5 })
    expect(a.field('weight')).toHaveValue('12345')
    a.leave()
    expect(a.shown()).toEqual(['10', '5'])
  })

  it('keeps a set that the other tab confirmed, and saves what is typed next', async () => {
    const { id, stored } = await oneSet()
    const a = await openTab(id)
    const b = await openTab(id)
    a.enter('weight')
    a.type('weight', '60')
    a.enter('reps')
    a.type('reps', '8')
    await waitFor(() => expect(b.shown()).toEqual(['60', '8']))
    b.confirm()
    await a.findUndo()

    a.empty('reps')
    await settle()
    expect(a.hasFocus('reps')).toBe(true)
    expect(a.shown()).toEqual(['60', ''])
    expect(await stored()).toMatchObject({ weightKg: 60, reps: 8, done: true })

    a.type('reps', '9')
    await settle()
    expect(await stored()).toMatchObject({ weightKg: 60, reps: 9, done: true })
    a.empty('reps')
    a.leave()
    await settle()
    expect(a.shown()).toEqual(['60', '8'])
    expect(await stored()).toMatchObject({ weightKg: 60, reps: 8, done: true })
  })

  it('shows what is stored on leaving a field that could not be put back', async () => {
    const { id, stored } = await oneSet()
    const a = await openTab(id)
    const b = await openTab(id)
    a.enter('weight')
    a.type('weight', '60')
    a.enter('reps')
    a.type('reps', '8')
    await waitFor(() => expect(b.shown()).toEqual(['60', '8']))
    b.confirm()
    await a.findUndo()

    a.empty('reps')
    a.leave()
    await settle()

    expect(a.shown()).toEqual(['60', '8'])
    expect(await stored()).toMatchObject({ weightKg: 60, reps: 8, done: true })
  })

  it('saves a number typed into a set that the other tab has just emptied', async () => {
    const { id, stored } = await oneSet()
    const a = await openTab(id)
    const b = await openTab(id)
    b.enter('weight')
    b.type('weight', '60')
    b.enter('reps')
    b.type('reps', '8')
    await waitFor(() => expect(a.shown()).toEqual(['60', '8']))
    a.enter('reps')

    // At once, so that the first tab has not seen the set being blank again.
    b.empty('reps')
    a.type('reps', '9')
    await settle()

    expect(await stored()).toMatchObject({ weightKg: 60, reps: 9 })
  })

  it('leaves a number that the other tab changed and then stored again', async () => {
    const { id, setId, stored } = await oneSet({ weightKg: 60, reps: 5 })
    const a = await openTab(id)
    a.enter('reps')
    a.type('reps', '8')
    await settle()
    for (const reps of [90, 8]) {
      await act(() => repo.updateSet(setId, { reps }))
      await settle()
    }

    a.empty('reps')
    a.leave()
    await settle()

    expect(a.shown()).toEqual(['60', '8'])
    expect(await stored()).toMatchObject({ reps: 8 })
  })

  it('saves the number shown when it is typed again over one of the other tab', async () => {
    const { id, setId, stored } = await oneSet({ weightKg: 60, reps: 5 })
    const a = await openTab(id)
    a.enter('reps')
    a.type('reps', '8')
    await settle()
    await act(() => repo.updateSet(setId, { reps: 9 }))
    await settle()

    // The text does not change, as when 8 is typed over a selected 8.
    a.type('reps', '8')
    await settle()

    expect(await stored()).toMatchObject({ reps: 8 })
  })

  it('shows all of a set that the other tab filled in while it was half typed here', async () => {
    const { id, setId } = await oneSet()
    const a = await openTab(id)
    a.enter('reps')
    a.type('reps', '8')
    a.enter('weight')
    await settle()
    await act(() => repo.updateSet(setId, { weightKg: 90, reps: 3 }))
    await settle()
    expect(a.shown()).toEqual(['', '8'])

    a.leave()

    expect(a.shown()).toEqual(['90', '3'])
  })
})

/** Numbers from 0 to 1 that are the same for the same seed. */
function createRandom(seed: number) {
  let state = seed
  return () => {
    state = (state + 0x6d2b79f5) | 0
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state)
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 2 ** 32
  }
}

describe('random edits of the same set in two tabs', () => {
  // Few numbers, that start alike, so that both tabs often store the same.
  const VALID = ['8', '80', '10', '100', '12', '1', '9']
  const REFUSED = {
    weight: ['12345', '100.555', '8.5.', 'x', '1,000'],
    reps: ['12345', '8.5', '0', '80x', '1,000'],
  }

  it.each(Array.from({ length: 16 }, (_, index) => index + 1))('seed %d', async (seed) => {
    const random = createRandom(seed)
    const pick = <T,>(from: readonly T[]) => from[Math.floor(random() * from.length)]
    const { id, stored } = await oneSet(
      random() < 0.5 ? undefined : { weightKg: 100, reps: 5, done: random() < 0.5 },
    )
    const log: string[] = []
    const problems: string[] = []

    // The database is slow, and fails at times, but keeps the order of the writes.
    let acting = 0
    let last: Promise<unknown> = Promise.resolve()
    const ownNumbers = [0, 1].map(() => ({}) as { weightKg?: number; reps?: number })
    const { updateSet, putBackSet } = repo
    function slowly<T>(write: (tab: number) => Promise<T>): Promise<T> {
      const tab = acting
      const delay = random() < 0.4 ? random() * 8 : 0
      const fails = random() < 0.08
      const result = last.then(async () => {
        if (delay > 0) await new Promise((resolve) => setTimeout(resolve, delay))
        if (fails) throw new Error('disk full')
        return write(tab)
      })
      last = result.catch(() => {})
      return result
    }
    vi.spyOn(repo, 'updateSet').mockImplementation((...args) =>
      slowly(async (tab) => {
        const before = await stored()
        const result = await updateSet(...args)
        const after = await stored()
        for (const name of ['weightKg', 'reps'] as const) {
          if (name in args[1] || before[name] !== after[name]) ownNumbers[tab][name] = after[name]
        }
        return result
      }),
    )
    vi.spyOn(repo, 'putBackSet').mockImplementation((...args) =>
      slowly(async (tab) => {
        const before = await stored()
        const result = await putBackSet(...args)
        const after = await stored()
        for (const name of ['weightKg', 'reps'] as const) {
          if (before[name] !== after[name] && before[name] !== ownNumbers[tab][name]) {
            problems.push(`put back over the other tab's ${name} ${before[name]}`)
          }
        }
        return result
      }),
    )

    const tabs = [await openTab(id), await openTab(id)]
    /** Waits until every write has settled and was seen. */
    async function quiet() {
      let seen
      do {
        seen = last
        await act(() => last)
        await settle(12)
      } while (seen !== last)
    }
    const isStored = async (tab: (typeof tabs)[number]) => {
      const set = await stored()
      const [weight, reps] = tab.shown()
      // Half of a blank set is only kept on screen.
      if (!set.done && set.reps === 0) return weight === '' || reps === ''
      return (
        weight !== '' && Number(weight.replace(',', '.')) === set.weightKg && Number(reps) === set.reps
      )
    }
    let name: Name = random() < 0.5 ? 'weight' : 'reps'
    const complain = (rule: string) => problems.push(rule)

    for (let step = 0; step < 14; step++) {
      acting = random() < 0.5 ? 0 : 1
      const tab = tabs[acting]
      // Mostly the same field again, so that the tabs get in each other's way.
      if (random() < 0.2) name = name === 'weight' ? 'reps' : 'weight'
      const action = random()
      if (action < 0.1) {
        log.push(`${acting} leaves`)
        tab.leave()
      } else if (action < 0.18) {
        log.push(`${acting} confirms or undoes`)
        tab.confirm()
      } else {
        const text = action < 0.6 ? pick(VALID) : action < 0.82 ? pick(REFUSED[name]) : ''
        log.push(`${acting} ${name} ${JSON.stringify(text)}`)
        if (!tab.hasFocus(name)) tab.enter(name)
        if (text === '') tab.empty(name)
        else tab.type(name, text)
        if (random() < 0.4) {
          await quiet()
          const set = await stored()
          const number = name === 'weight' ? set.weightKg : set.reps
          const isValid = VALID.includes(text)
          const isHalf = !set.done && set.reps === 0 && tab.shown().some((shown) => shown === '')
          if (isValid && number !== Number(text) && !tab.hasError() && !isHalf) {
            complain(`${name} ${text} is not saved, without an error`)
          }
        }
        if (!tab.hasFocus(name)) complain('lost the focus')
        if (tab.field(name).value !== text) complain(`${text} was disturbed`)
      }
      if (random() < 0.25) {
        for (const [index, each] of tabs.entries()) {
          acting = index
          each.leave()
        }
        await quiet()
        for (const [index, each] of tabs.entries()) {
          if (!each.hasError() && !(await isStored(each))) {
            const set = await stored()
            complain(`${index} shows ${each.shown().join(' x ')}, not ${set.weightKg} x ${set.reps}`)
          }
        }
      }
      if (problems.length > 0) break
    }

    expect({ problems, log: problems.length > 0 ? log : [] }).toEqual({ problems: [], log: [] })
    await quiet()
  })
})

// So that nothing above looks at the wrong document.
it('opens each tab in its own document', async () => {
  const { id } = await oneSet()
  await openTab(id)
  expect(screen.queryByLabelText('Set 1 reps')).not.toBeInTheDocument()
})
