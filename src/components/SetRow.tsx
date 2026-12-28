import { Check, X } from 'lucide-react'
import * as m from 'motion/react-m'
import { useId, useState } from 'react'
import { compareParts, compareSets } from '../lib/compare.ts'
import { createDoubleTapGuard } from '../lib/doubleTap.ts'
import { cn } from '../lib/utils.ts'
import type { SetEntry, Unit } from '../types.ts'
import { Button } from './ui/button.tsx'
import { useSetFields, type WriteSet } from './useSetFields.ts'

interface Props {
  set: SetEntry
  /** When the set was read. */
  readAt: number
  /** Position within its exercise, from 1. */
  number: number
  unit: Unit
  /** The set with the same number last time, if any. */
  before?: Pick<SetEntry, 'weightKg' | 'reps'>
  onWrite: WriteSet
  onConfirm: () => void
  onDelete: () => void
}

export function SetRow({ set, readAt, number, unit, before, onWrite, onConfirm, onDelete }: Props) {
  const { weight, reps, toggleDone } = useSetFields(set, readAt, unit, onWrite)
  const [repeatsConfirm] = useState(createDoubleTapGuard)
  const messageId = useId()

  async function toggle() {
    if ((await toggleDone()) && !set.done) onConfirm()
  }

  const describeField = ({ text, isValid, message }: typeof weight, id: string) => ({
    'aria-invalid': !isValid && (text !== '' || set.done),
    'aria-describedby': message ? id : undefined,
  })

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
        {...describeField(weight, `${messageId}weight`)}
        {...weight.inputProps}
      />
      <input
        type="text"
        inputMode="numeric"
        className={fieldClass}
        autoComplete="off"
        aria-label={`Set ${number} reps`}
        {...describeField(reps, `${messageId}reps`)}
        {...reps.inputProps}
      />
      <Button
        type="button"
        variant={set.done ? 'default' : 'secondary'}
        className={cn('h-14 w-full px-0', !set.done && 'text-muted-foreground')}
        aria-label={`${set.done ? 'Undo' : 'Confirm'} set ${number}`}
        disabled={!set.done && !(weight.isValid && reps.isValid)}
        onClick={(event) => {
          // The second tap of a double tap would undo the first.
          if (!repeatsConfirm(event.nativeEvent)) void toggle()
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
      {set.done && before && <Difference set={set} before={before} unit={unit} />}
      {weight.message && <Message id={`${messageId}weight`}>{weight.message}</Message>}
      {reps.message && <Message id={`${messageId}reps`}>{reps.message}</Message>}
    </div>
  )
}

/** Not announced, as it changes with every digit that is typed. */
function Difference({ set, before, unit }: Required<Pick<Props, 'set' | 'before' | 'unit'>>) {
  const { weight, reps } = compareParts(set, before, unit)
  return (
    <p className="col-start-2 -col-end-1 px-1 pb-0.5 text-sm text-muted-foreground tabular-nums">
      {weight ? (
        <>
          <span className={cn(weight.startsWith('+') && 'font-semibold text-primary')}>{weight}</span>
          {reps && `, ${reps}`}
        </>
      ) : (
        compareSets(set, before, unit)
      )}
    </p>
  )
}

function Message({ id, children }: { id: string; children: string }) {
  return (
    <p id={id} role="alert" className="col-span-full px-1 text-danger">
      {children}
    </p>
  )
}
