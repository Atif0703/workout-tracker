import { Check, X } from 'lucide-react'
import * as m from 'motion/react-m'
import { useId, useState } from 'react'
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
  onConfirm: () => void
  onDelete: () => void
}

export function SetRow({ set, number, unit, onSave, onConfirm, onDelete }: Props) {
  const isBlank = !set.done && set.reps === 0
  const stored = {
    weight: isBlank ? '' : toFieldText(set.weightKg, unit),
    reps: isBlank ? '' : String(set.reps),
  }
  const weight = useSetField(stored.weight)
  const reps = useSetField(stored.reps)
  const [repeatsConfirm] = useState(createDoubleTapGuard)

  const isValid = parseSet(weight.text, reps.text, stored) !== null

  /**
   * Writes whichever fields are not known to be stored, if valid, plus any extra patch.
   * As one that is stored isn't written, a weight shown rounded is not overwritten by
   * the rounding.
   */
  async function save(weightText: string, repsText: string, extra: SetPatch = {}) {
    const parsed = parseSet(weightText, repsText, stored)
    const patch = { ...extra }
    const writes: ((worked: boolean) => void)[] = []
    if (parsed && weight.isUnsaved(weightText)) {
      patch.weightKg = toKg(parsed.weight, unit)
      const stored = toFieldText(patch.weightKg, unit)
      writes.push(weight.startWrite({ text: weightText, stored }))
    }
    if (parsed && reps.isUnsaved(repsText)) {
      patch.reps = parsed.reps
      writes.push(reps.startWrite({ text: repsText, stored: String(parsed.reps) }))
    }
    if (Object.keys(patch).length === 0) return true

    const saved = await onSave(patch)
    for (const settle of writes) settle(saved)
    return saved
  }

  async function toggleDone() {
    if (set.done) {
      await save(weight.text, reps.text, { done: false })
    } else if (await save(weight.text, reps.text, { done: true })) {
      onConfirm()
    }
  }

  // A field is checked on its own by pairing it with a value that always passes.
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
        onChange={(event) => {
          weight.setText(event.target.value)
          void save(event.target.value, reps.text)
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
        onChange={(event) => {
          reps.setText(event.target.value)
          void save(weight.text, event.target.value)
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
