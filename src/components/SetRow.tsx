import { useRef, useState } from 'react'
import { toFieldText, toKg } from '../lib/units.ts'
import { parseSet } from '../lib/validate.ts'
import type { SetEntry, Unit } from '../types.ts'

export type SetPatch = Partial<Pick<SetEntry, 'weightKg' | 'reps' | 'done'>>

interface Props {
  set: SetEntry
  /** Position within its exercise, from 1. */
  number: number
  unit: Unit
  /** Resolves to false if the write failed. */
  onSave: (patch: SetPatch) => Promise<boolean>
  onConfirm: () => void
  onDelete: () => void
}

export function SetRow({ set, number, unit, onSave, onConfirm, onDelete }: Props) {
  // The inputs own their text from here on: stored data never overwrites what is being typed.
  const isBlank = !set.done && set.reps === 0
  const [weight, setWeight] = useState(() => (isBlank ? '' : toFieldText(set.weightKg, unit)))
  const [reps, setReps] = useState(() => (isBlank ? '' : String(set.reps)))
  // The text known to match what is stored; null while a write is unsettled or after it
  // failed. A field is only written when it differs, so a weight shown rounded is not
  // overwritten by the rounding.
  const stored = useRef<{ weight: string | null; reps: string | null }>({ weight, reps })
  const latestWrite = useRef<{ weight?: object; reps?: object }>({})

  const isValid = parseSet(weight, reps) !== null

  /** Writes whichever fields are not known to be stored, if valid, plus any extra patch. */
  async function save(weightText: string, repsText: string, extra: SetPatch = {}) {
    const parsed = parseSet(weightText, repsText)
    const patch = { ...extra }
    const write = {}
    if (parsed && weightText !== stored.current.weight) {
      patch.weightKg = toKg(parsed.weight, unit)
      stored.current.weight = null
      latestWrite.current.weight = write
    }
    if (parsed && repsText !== stored.current.reps) {
      patch.reps = parsed.reps
      stored.current.reps = null
      latestWrite.current.reps = write
    }
    if (Object.keys(patch).length === 0) return true

    const saved = await onSave(patch)
    if (saved) {
      // A newer write of the same field may still be on its way.
      if (latestWrite.current.weight === write) stored.current.weight = weightText
      if (latestWrite.current.reps === write) stored.current.reps = repsText
    }
    return saved
  }

  async function toggleDone() {
    if (set.done) {
      await save(weight, reps, { done: false })
    } else if (await save(weight, reps, { done: true })) {
      onConfirm()
    }
  }

  // A field is checked on its own by pairing it with a value that always passes.
  const flag = (text: string, fieldIsValid: boolean) =>
    !fieldIsValid && (text !== '' || set.done)

  return (
    <li className={set.done ? 'set-row done' : 'set-row'}>
      <span className="set-number" aria-hidden="true">
        {number}
      </span>
      <input
        type="text"
        inputMode="decimal"
        autoComplete="off"
        aria-label={`Set ${number} weight (${unit})`}
        aria-invalid={flag(weight, parseSet(weight, '1') !== null)}
        value={weight}
        onChange={(event) => {
          setWeight(event.target.value)
          void save(event.target.value, reps)
        }}
      />
      <input
        type="text"
        inputMode="numeric"
        autoComplete="off"
        aria-label={`Set ${number} reps`}
        aria-invalid={flag(reps, parseSet('0', reps) !== null)}
        value={reps}
        onChange={(event) => {
          setReps(event.target.value)
          void save(weight, event.target.value)
        }}
      />
      <button
        type="button"
        className="confirm-set"
        aria-label={`${set.done ? 'Undo' : 'Confirm'} set ${number}`}
        disabled={!set.done && !isValid}
        onClick={() => void toggleDone()}
      >
        ✓
      </button>
      <button type="button" className="delete-set" aria-label={`Delete set ${number}`} onClick={onDelete}>
        ✕
      </button>
    </li>
  )
}
