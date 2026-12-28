import { Check, X } from 'lucide-react'
import * as m from 'motion/react-m'
import { useId, useState } from 'react'
import type { SetUndo } from '../db/repo.ts'
import { createDoubleTapGuard } from '../lib/doubleTap.ts'
import { toFieldText, toKg } from '../lib/units.ts'
import { cn } from '../lib/utils.ts'
import { isTooMuch, MAX_AMOUNT, parseSet } from '../lib/validate.ts'
import type { SetEntry, Unit } from '../types.ts'
import { Button } from './ui/button.tsx'
import { useSetField } from './useSetField.ts'

export type SetPatch = Partial<Pick<SetEntry, 'weightKg' | 'reps' | 'done'>>

interface Props {
  set: SetEntry
  /** Position within its exercise, from 1. */
  number: number
  unit: Unit
  /** Resolves to false if the write failed. */
  onSave: (patch: SetPatch) => Promise<boolean>
  /** Undoes writes of `onSave`. Resolves to false if that failed. */
  onPutBack: (undo: SetUndo) => Promise<boolean>
  onConfirm: () => void
  onDelete: () => void
}

export function SetRow({ set, number, unit, onSave, onPutBack, onConfirm, onDelete }: Props) {
  const isBlank = !set.done && set.reps === 0
  const stored = {
    weight: isBlank ? '' : toFieldText(set.weightKg, unit),
    reps: isBlank ? '' : String(set.reps),
  }
  const weight = useSetField(stored.weight, set.weightKg)
  const reps = useSetField(stored.reps, set.reps)
  const [repeatsConfirm] = useState(createDoubleTapGuard)

  const isValid = parseSet(weight.text, reps.text, stored) !== null

  /** Makes what is typed or stored so far the values that a refused text goes back to. */
  function beginEdit() {
    weight.beginEdit()
    reps.beginEdit()
  }

  /**
   * Undoes what was stored on the way to a text that is refused or empty, such as the 1234 of
   * 12345, so that no shortened number stays behind. The text itself stays, as unsaved.
   */
  async function putBack(name: 'weight' | 'reps') {
    // What was blank goes back to that as a whole: one number alone is not a set.
    const wasBlank = reps.getBefore() === 0
    const undo: SetUndo = {}
    const writes: ((worked: boolean) => void)[] = []

    const weightUndo = name === 'weight' || wasBlank ? weight.getUndo() : null
    if (weightUndo) {
      undo.weightKg = weightUndo
      const text = wasBlank ? '' : toFieldText(weightUndo.to, unit)
      writes.push(weight.startWrite({ text: null, stored: text, value: weightUndo.to, isUndo: true }))
    }
    const repsUndo = name === 'reps' || wasBlank ? reps.getUndo() : null
    if (repsUndo) {
      undo.reps = repsUndo
      const text = wasBlank ? '' : String(repsUndo.to)
      writes.push(reps.startWrite({ text: null, stored: text, value: repsUndo.to, isUndo: true }))
    }
    if (name === 'weight' || (wasBlank && weight.text !== '')) weight.markUnstored()
    if (name === 'reps' || (wasBlank && reps.text !== '')) reps.markUnstored()

    if (writes.length === 0) return
    const worked = await onPutBack(undo)
    for (const settle of writes) settle(worked)
  }

  /**
   * Writes whichever fields are not known to be stored, if valid, plus any extra patch.
   * As one that is stored isn't written, a weight shown rounded is not overwritten by
   * the rounding.
   */
  async function save(weightText: string, repsText: string, extra: SetPatch = {}) {
    // A field is checked on its own by pairing it with a value that always passes.
    const parsedWeight = parseSet(weightText, '1', stored)
    const parsedReps = parseSet('0', repsText, stored)
    // A blank set takes both or nothing. After that, one that is no good holds up no other.
    const isStarted = reps.getHeld() !== 0
    const canSave = isStarted || (parsedWeight !== null && parsedReps !== null)

    const patch = { ...extra }
    const writes: ((worked: boolean) => void)[] = []
    if (canSave && parsedWeight && weight.isUnsaved(weightText)) {
      const value = toKg(parsedWeight.weight, unit)
      patch.weightKg = value
      const text = toFieldText(value, unit)
      writes.push(weight.startWrite({ text: weightText, stored: text, value }))
    }
    if (canSave && parsedReps && reps.isUnsaved(repsText)) {
      const value = parsedReps.reps
      patch.reps = value
      writes.push(reps.startWrite({ text: repsText, stored: String(value), value }))
    }
    if (Object.keys(patch).length === 0) return true

    const saved = await onSave(patch)
    for (const settle of writes) settle(saved)
    return saved
  }

  /** Shows the number again in a field that is left empty, as that is what the set has. */
  function leaveField(name: 'weight' | 'reps') {
    const field = name === 'weight' ? weight : reps
    if (field.text.trim() !== '') {
      field.inputProps.onBlur()
      return
    }
    const held = field.getHeld()
    const isBlank = reps.getHeld() === 0
    field.showHeld(isBlank ? '' : name === 'weight' ? toFieldText(held, unit) : String(held))
  }

  /** Saves a field that was typed in, or undoes the edit if the text is no number to store. */
  function type(name: 'weight' | 'reps', text: string) {
    const parsed = name === 'weight' ? parseSet(text, '1', stored) : parseSet('0', text, stored)
    if (parsed === null) void putBack(name)
    else void save(name === 'weight' ? text : weight.text, name === 'reps' ? text : reps.text)
  }

  async function toggleDone() {
    const saving = save(weight.text, reps.text, { done: !set.done })
    // The button may not take the focus, and typing go on in the same field.
    beginEdit()
    if ((await saving) && !set.done) onConfirm()
  }

  const flag = (text: string, fieldIsValid: boolean) =>
    !fieldIsValid && (text !== '' || set.done)

  const tooMuchId = useId()
  const weightIsTooMuch = weight.text !== stored.weight && isTooMuch(weight.text)
  const repsAreTooMuch = reps.text !== stored.reps && isTooMuch(reps.text)

  const fieldClass = cn(
    'field h-14 w-full px-0 text-center font-display text-[1.625rem] leading-none font-bold tabular-nums transition-colors duration-150 xs:text-[2rem]',
    set.done && 'border-primary bg-transparent',
  )

  return (
    <div
      className={cn(
        'grid grid-cols-(--set-columns) items-center gap-1 rounded-xl p-1 transition-colors duration-150 xs:gap-1.5',
        set.done && 'bg-primary/15',
      )}
    >
      <span
        className="text-center font-display text-lg font-bold text-muted-foreground tabular-nums"
        aria-hidden="true"
      >
        {number}
      </span>
      <input
        type="text"
        inputMode="decimal"
        className={fieldClass}
        autoComplete="off"
        aria-label={`Set ${number} weight (${unit})`}
        aria-invalid={flag(weight.text, parseSet(weight.text, '1', stored) !== null)}
        aria-describedby={weightIsTooMuch ? tooMuchId : undefined}
        {...weight.inputProps}
        onFocus={() => {
          beginEdit()
          weight.inputProps.onFocus()
        }}
        onBlur={() => leaveField('weight')}
        onChange={(event) => {
          weight.setText(event.target.value)
          type('weight', event.target.value)
        }}
      />
      <input
        type="text"
        inputMode="numeric"
        className={fieldClass}
        autoComplete="off"
        aria-label={`Set ${number} reps`}
        aria-invalid={flag(reps.text, parseSet('0', reps.text, stored) !== null)}
        aria-describedby={repsAreTooMuch ? tooMuchId : undefined}
        {...reps.inputProps}
        onFocus={() => {
          beginEdit()
          reps.inputProps.onFocus()
        }}
        onBlur={() => leaveField('reps')}
        onChange={(event) => {
          reps.setText(event.target.value)
          type('reps', event.target.value)
        }}
      />
      <Button
        type="button"
        variant={set.done ? 'default' : 'secondary'}
        className={cn('h-14 w-full px-0', !set.done && 'text-muted-foreground')}
        aria-label={`${set.done ? 'Undo' : 'Confirm'} set ${number}`}
        disabled={!set.done && !isValid}
        onClick={(event) => {
          // The second tap of a double tap would undo the first.
          if (!repeatsConfirm(event.nativeEvent)) void toggleDone()
        }}
      >
        <m.span initial={false} animate={{ scale: set.done ? [0.6, 1.2, 1] : 1 }}>
          <Check aria-hidden strokeWidth={3.5} className="size-7" />
        </m.span>
      </Button>
      <Button
        type="button"
        variant="ghost-destructive"
        className="h-14 px-0"
        aria-label={`Delete set ${number}`}
        onClick={onDelete}
      >
        <X aria-hidden />
      </Button>
      {(weightIsTooMuch || repsAreTooMuch) && (
        <p id={tooMuchId} role="alert" className="col-span-full px-1 text-danger">
          The most you can enter is {MAX_AMOUNT}.
        </p>
      )}
    </div>
  )
}
