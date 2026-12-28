import { type ChangeEvent, type FocusEvent, type FormEvent, useLayoutEffect, useRef, useState } from 'react'
import * as repo from '../db/repo.ts'
import type { SetEdit, SetNumber, StoredSet } from '../db/repo.ts'
import { toFieldText, toKg } from '../lib/units.ts'
import { parseSet, whyRefused } from '../lib/validate.ts'
import type { SetEntry, Unit } from '../types.ts'
import type { Refusal } from './useRefusalGuard.ts'

/** What of a set a write changes. */
export type SetKey = SetNumber | 'done'

/**
 * Runs `write` for these keys, and may repeat it for one of them if it fails. Resolves to
 * whether it worked.
 */
export type WriteSet = (keys: SetKey[], write: (keys: SetKey[]) => Promise<void>) => Promise<boolean>

interface Write {
  isFailed: boolean
}

interface Field {
  /** What is typed, or shown while the input has the focus. Null to show what is stored. */
  text: string | null
  /** The number that this text is, in kg for a weight. Null if it is none that can be stored. */
  value: number | null
  /** Whether it was typed and is not known to be stored. */
  isTyped: boolean
  /** The newest write, until it has worked. */
  write: Write | null
  /** What to show instead of the stored number until then, if there is no text. */
  expected: { text: string; value: number | null } | null
  /** Whether it was left with a text that could not be stored. */
  wasRefused: boolean
}

const NUMBERS: SetNumber[] = ['weightKg', 'reps']

const newField = (): Field => ({
  text: null,
  value: null,
  isTyped: false,
  write: null,
  expected: null,
  wasRefused: false,
})

const newState = (stored: StoredSet) => ({
  /** The newest that is known of the database: from a read, or from a write here. */
  stored,
  /** What the edit in progress has stored, and over what. The writes keep it. */
  edit: {} as SetEdit,
  fields: { weightKg: newField(), reps: newField() },
  /** When a field with a refused text was left, until a button has told of it. */
  refusalLeftAt: null as number | null,
  /** When a button told of it. */
  refusalToldAt: null as number | null,
})
type State = ReturnType<typeof newState>

function storedText({ stored }: State, name: SetNumber, unit: Unit) {
  if (repo.isBlankSet(stored)) return ''
  return name === 'weightKg' ? toFieldText(stored.weightKg, unit) : String(stored.reps)
}

function shownText(state: State, name: SetNumber, unit: Unit) {
  const { text, write, expected } = state.fields[name]
  return text ?? (write ? expected?.text : null) ?? storedText(state, name, unit)
}

/** The number that a text of this field stands for, or null if it can't be stored. */
function toNumber(state: State, name: SetNumber, text: string, unit: Unit) {
  // The weight may be shown rounded, and be from before there was a maximum.
  if (text !== '' && text === storedText(state, name, unit)) return state.stored[name]
  const { write, expected } = state.fields[name]
  if (write && expected && text === expected.text) return expected.value
  // A field is checked on its own by pairing it with a value that always passes.
  if (name === 'reps') return parseSet('0', text)?.reps ?? null
  const parsed = parseSet(text, '1')
  return parsed && toKg(parsed.weight, unit)
}

function describe(state: State, name: SetNumber, unit: Unit) {
  const text = shownText(state, name, unit)
  const isValid = toNumber(state, name, text, unit) !== null
  const { text: typed, wasRefused, write } = state.fields[name]
  // Not one that is only shown, which nobody could correct by leaving the field.
  const isRefused = typed !== null && !isValid && text.trim() !== ''
  let message: string | null = null
  if (isRefused) {
    message = whyRefused(name === 'reps' ? 'reps' : 'weight', text)
  } else if (wasRefused && !write?.isFailed) {
    const amount = name === 'weightKg' ? `${text} ${unit}` : `${text} ${text === '1' ? 'rep' : 'reps'}`
    message =
      text === ''
        ? `Not saved. The set has no ${name === 'weightKg' ? 'weight' : 'reps'} yet.`
        : `Not saved. The set still has ${amount}.`
  }
  return { text, isValid, isRefused, message }
}

const describeAll = (state: State, unit: Unit) => ({
  weightKg: describe(state, 'weightKg', unit),
  reps: describe(state, 'reps', unit),
})

/**
 * The two inputs of a set. The database decides what the set has: every write returns what is
 * stored after it, and each input shows that, except while it has the focus or holds something
 * that is still to be saved.
 */
export function useSetFields(
  set: SetEntry,
  readAt: number,
  unit: Unit,
  onWrite: WriteSet,
  onRefuse: (refusal: Refusal) => void,
) {
  const read: StoredSet = { weightKg: set.weightKg, reps: set.reps, done: set.done, at: readAt }
  const ref = useRef(newState(read))
  const [shown, setShown] = useState(() => describeAll(newState(read), unit))
  const weightInput = useRef<HTMLInputElement>(null)
  const repsInput = useRef<HTMLInputElement>(null)
  /** Whether the tap in progress is what gives an input the focus. */
  const isFocusingTap = useRef(false)

  const inputOf = (name: SetNumber) => (name === 'weightKg' ? weightInput : repsInput).current
  function hasFocus(name: SetNumber) {
    const input = inputOf(name)
    return input !== null && input.ownerDocument.activeElement === input
  }

  /** Takes in what is stored, unless something newer is known. Returns whether it did. */
  function learn(stored: StoredSet) {
    const state = ref.current
    if (stored.at <= state.stored.at) return false
    state.stored = stored
    // Drops what another tab has replaced, before it can store the same number again.
    const isWriting = NUMBERS.some((name) => state.fields[name].write)
    if (!isWriting) state.edit = repo.remainingEdit(state.edit, stored)
    return true
  }

  /** Shows what is stored where nothing is being typed or saved. */
  function update(isRowInUse = NUMBERS.some(hasFocus)) {
    const state = ref.current
    const isBlank = repo.isBlankSet(state.stored)
    for (const name of NUMBERS) {
      const field = state.fields[name]
      if (field.value === null || field.write || hasFocus(name)) continue
      if (!isBlank && field.value === state.stored[name]) {
        // Its text stays as it was typed, such as "62,5".
        field.isTyped = false
      } else if (!field.isTyped || !(isBlank || isRowInUse)) {
        // One number of a blank set would wait for the other.
        field.text = null
        field.value = null
        field.isTyped = false
      }
    }
    setShown(describeAll(state, unit))
  }

  useLayoutEffect(() => {
    if (learn(read)) update()
  })

  /** Runs a write, now and if it is repeated, and takes in what is stored after it. */
  function run(keys: SetKey[], write: (keys: SetKey[]) => Promise<StoredSet | undefined>) {
    const { fields } = ref.current
    const own: Write = { isFailed: false }
    for (const name of NUMBERS) if (keys.includes(name)) fields[name].write = own

    return onWrite(keys, async (some) => {
      let stored
      try {
        stored = await write(some)
      } catch (error) {
        own.isFailed = true
        update()
        throw error
      }
      if (stored) learn(stored)
      for (const name of NUMBERS) {
        const field = fields[name]
        if (!some.includes(name) || field.write !== own) continue
        field.write = null
        if (!stored || field.value === null) continue
        // A blank set has neither number, so one that is typed still waits for the other.
        if (repo.isBlankSet(stored)) field.isTyped = true
        else if (stored[name] === field.value) field.isTyped = false
      }
      update()
    })
  }

  /** Writes the numbers that were typed and are not known to be stored, and `done` if given. */
  function save(done?: boolean) {
    const state = ref.current
    const { fields, edit } = state
    const numberShown = (name: SetNumber) =>
      fields[name].value ?? toNumber(state, name, shownText(state, name, unit), unit)
    const patch: Partial<Record<SetNumber, number>> & { done?: boolean } = {}
    for (const name of NUMBERS) {
      const { isTyped, value } = fields[name]
      if (isTyped && value !== null) patch[name] = value
    }
    if (done !== undefined) patch.done = done
    const keys = Object.keys(patch) as SetKey[]
    if (keys.length === 0) return Promise.resolve(true)

    const weightKg = numberShown('weightKg')
    const reps = numberShown('reps')
    const whole = weightKg !== null && reps !== null ? { weightKg, reps } : null
    return run(keys, (some) => {
      const part = Object.fromEntries(some.map((key) => [key, patch[key]]))
      return repo.updateSet(set.id, part, { edit, whole })
    })
  }

  /**
   * Undoes what this edit stored on the way to a text that is refused or empty, such as the
   * 1234 of 12345, so that no shortened number stays behind.
   */
  function putBack(name: SetNumber) {
    const { stored, edit } = ref.current
    // What was blank goes back to that as a whole, whatever is still being written.
    const isWhole = repo.isBlankSet(stored) || edit.reps?.to === 0
    void run(isWhole ? NUMBERS : [name], () => repo.putBackSet(set.id, edit, [name]))
  }

  function beginEdit() {
    ref.current.edit = {}
  }

  function type(name: SetNumber, text: string) {
    const state = ref.current
    const field = state.fields[name]
    field.text = text
    field.value = toNumber(state, name, text, unit)
    field.isTyped = field.value !== null
    field.expected = null
    for (const each of NUMBERS) state.fields[each].wasRefused = false
    state.refusalLeftAt = null
    state.refusalToldAt = null
    if (field.value === null) putBack(name)
    else void save()
    if (holdsRefused(name)) onRefuse(refusal)
    update()
  }

  function enter(name: SetNumber) {
    const state = ref.current
    const field = state.fields[name]
    // From here on it changes only by typing.
    field.text = shownText(state, name, unit)
    field.value = toNumber(state, name, field.text, unit)
    beginEdit()
    inputOf(name)?.select()
  }

  const holdsRefused = (name: SetNumber) => describe(ref.current, name, unit).isRefused

  const refusal: Refusal = {
    isHeld: () => NUMBERS.some((name) => inputOf(name) && holdsRefused(name)),
    leftAt: () => ref.current.refusalLeftAt,
    toldAt: () => ref.current.refusalToldAt,
    tell(now) {
      for (const name of NUMBERS) {
        if (!holdsRefused(name)) continue
        // On an iPhone a button does not take the focus.
        inputOf(name)?.blur()
        if (holdsRefused(name)) leave(name)
      }
      ref.current.refusalLeftAt = null
      ref.current.refusalToldAt = now
    },
    show() {
      const name = NUMBERS.find((name) => ref.current.fields[name].wasRefused)
      if (name) inputOf(name)?.scrollIntoView({ block: 'center' })
    },
  }

  function leave(name: SetNumber, next: EventTarget | null = null) {
    const state = ref.current
    const field = state.fields[name]
    if (field.value === null) {
      field.wasRefused ||= holdsRefused(name)
      const before = state.edit[name]?.to
      if (before === undefined) {
        const text = storedText(state, name, unit)
        field.expected = { text, value: text === '' ? null : state.stored[name] }
      } else if (state.edit.reps?.to === 0) {
        field.expected = { text: '', value: null }
      } else {
        const text = name === 'weightKg' ? toFieldText(before, unit) : String(before)
        field.expected = { text, value: before }
      }
      field.text = null
    }
    update(NUMBERS.some((other) => next !== null && next === inputOf(other)))
  }

  function toggleDone() {
    const saving = save(!set.done)
    // The button may not take the focus, and typing go on in the same field.
    beginEdit()
    update()
    return saving
  }

  /** Focusing an input selects its contents, so that typing replaces them. */
  const inputProps = (name: SetNumber) => ({
    ref: name === 'weightKg' ? weightInput : repsInput,
    value: shown[name].text,
    onFocus: () => enter(name),
    onBlur: (event: FocusEvent) => {
      // When the whole window loses the focus, the input still has it on coming back.
      if (hasFocus(name)) return
      if (holdsRefused(name)) ref.current.refusalLeftAt = event.timeStamp
      leave(name, event.relatedTarget)
    },
    onPointerDown: () => {
      isFocusingTap.current = !hasFocus(name)
    },
    // The rest of the tap that gave the focus would put the cursor where it landed.
    onClick: () => {
      if (isFocusingTap.current) inputOf(name)?.select()
      isFocusingTap.current = false
    },
    // Unlike onChange, also called when what is typed over the text is the same. It comes first.
    onInput: (event: FormEvent<HTMLInputElement>) => type(name, event.currentTarget.value),
    onChange: (event: ChangeEvent<HTMLInputElement>) => {
      if (event.target.value !== ref.current.fields[name].text) type(name, event.target.value)
    },
  })

  return {
    weight: { ...shown.weightKg, inputProps: inputProps('weightKg') },
    reps: { ...shown.reps, inputProps: inputProps('reps') },
    toggleDone,
    refusal,
  }
}
