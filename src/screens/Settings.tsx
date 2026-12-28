import { Download, Save, Upload } from 'lucide-react'
import { useState } from 'react'
import { ScreenTitle } from '../components/ScreenTitle.tsx'
import { Button } from '../components/ui/button.tsx'
import { useBusy } from '../components/useBusy.ts'
import * as repo from '../db/repo.ts'
import { useRead } from '../db/useRead.ts'
import { BackupError, backupFile, readBackup, type Backup } from '../lib/backup.ts'
import { toCsv } from '../lib/csv.ts'
import { DOUBLE_TAP_TIME } from '../lib/doubleTap.ts'
import { localDay } from '../lib/format.ts'
import { saveFile } from '../lib/saveFile.ts'
import { cn } from '../lib/utils.ts'
import { MAX_AMOUNT } from '../lib/validate.ts'
import type { Unit } from '../types.ts'

const UNITS: Unit[] = ['kg', 'lb']
// Makes Excel read the file as UTF-8, so accented names survive.
const BYTE_ORDER_MARK = '\uFEFF'

// Null if the data could not be read.
const loadRows = () => repo.exportRows().catch(() => null)
const loadBackup = () => repo.createBackup().catch(() => null)

function csvFile(rows: Parameters<typeof toCsv>[0]) {
  const type = 'text/csv;charset=utf-8'
  return new File([BYTE_ORDER_MARK, toCsv(rows)], `workouts-${localDay(Date.now())}.csv`, { type })
}

const isEmpty = ({ workouts, exercises, routines }: Backup) =>
  workouts.length + exercises.length + routines.length === 0

const counted = (count: number, noun: string) => `${count} ${noun}${count === 1 ? '' : 's'}`

/** Such as "1 workout, 2 routines and 1 note", or nothing if all are 0. */
function listCounts(counts: [count: number, noun: string][]) {
  const parts = counts.filter(([count]) => count > 0).map(([count, noun]) => counted(count, noun))
  const last = parts.pop()
  return parts.length > 0 ? `${parts.join(', ')} and ${last}` : last
}

function describeRestored(result: Awaited<ReturnType<typeof repo.restoreBackup>>) {
  const { added, skipped, lowered, exercises, routines, notes } = result
  const list = listCounts([
    [added, 'workout'],
    [exercises, 'exercise'],
    [routines, 'routine'],
    [notes, 'note'],
  ])
  if (!list) return 'There was nothing new in the backup.'
  const were = (count: number) => (count === 1 ? 'was' : 'were')
  const parts = [`Added ${list}.`]
  if (skipped > 0) parts.push(`${counted(skipped, 'workout')} ${were(skipped)} already here.`)
  if (lowered > 0) {
    const sets = counted(lowered, 'set')
    parts.push(`${sets} ${were(lowered)} over ${MAX_AMOUNT} and ${were(lowered)} lowered to it.`)
  }
  return parts.join(' ')
}

export function Settings() {
  const unit = useRead(repo.getUnit)
  // Read ahead of the tap: iOS only allows sharing straight from one.
  // Counts the reads that failed, so that the next tap has a fresh one.
  const [failedReads, setFailedReads] = useState(0)
  const rows = useRead(loadRows, [failedReads])
  const backup = useRead(loadBackup, [failedReads])
  const [error, setError] = useState<string | null>(null)
  const [status, setStatus] = useState<string | null>(null)
  /** What there was nothing of to save, until there is. */
  const [nothingTo, setNothingTo] = useState<'export' | 'back up' | null>(null)
  if (nothingTo === 'export' && rows && rows.length > 0) setNothingTo(null)
  if (nothingTo === 'back up' && backup && !isEmpty(backup)) setNothingTo(null)
  // While a file is saved or restored, nothing else can be done here.
  const { busy, run } = useBusy()

  async function chooseUnit(choice: Unit) {
    try {
      await repo.setUnit(choice)
      setError(null)
    } catch {
      setError("Couldn't save the unit. Please try again.")
    }
  }

  function clearMessages() {
    setError(null)
    setStatus(null)
    setNothingTo(null)
  }

  /** Hands over what was read as a file. `failed` is the message if that goes wrong. */
  async function save<T>(data: T | null | undefined, toFile: (data: T) => File, failed: string) {
    try {
      if (!data) throw new Error('The data could not be read')
      await saveFile(toFile(data))
      // A download begins at once, so the second tap of a double tap would make another.
      await new Promise((resolve) => setTimeout(resolve, DOUBLE_TAP_TIME))
    } catch {
      if (data === null) setFailedReads((count) => count + 1)
      setError(failed)
    }
  }

  async function exportCsv(button: HTMLElement) {
    clearMessages()
    if (rows?.length === 0) {
      setNothingTo('export')
      return
    }
    const failed = "Couldn't export your workouts. Please try again."
    await run(button, () => save(rows, csvFile, failed))
  }

  async function saveBackup(button: HTMLElement) {
    clearMessages()
    if (backup && isEmpty(backup)) {
      setNothingTo('back up')
      return
    }
    const toFile = (data: Backup) => backupFile({ ...data, savedAt: Date.now() })
    const failed = "Couldn't save a backup. Please try again."
    await run(button, () => save(backup, toFile, failed))
  }

  async function restore(input: HTMLInputElement) {
    const file = input.files?.[0]
    if (!file) return
    clearMessages()
    await run(input, async () => {
      try {
        setStatus(describeRestored(await repo.restoreBackup(await readBackup(file))))
      } catch (error) {
        setError(
          error instanceof BackupError
            ? error.message
            : "Couldn't restore the backup. Nothing was changed. Please try again.",
        )
      }
      // So that the same file can be chosen again.
      input.value = ''
    })
  }

  return (
    <div className="flex flex-col gap-4">
      <ScreenTitle>Settings</ScreenTitle>
      {unit && (
        <fieldset className="card px-4 pb-4">
          {/* Floated, as a legend otherwise sits on the card's edge. */}
          <legend className="heading float-left w-full pt-4 pb-3">Weight unit</legend>
          <div className="clear-both flex gap-1 rounded-lg border border-input bg-background p-1">
            {UNITS.map((choice) => (
              <label
                key={choice}
                className="relative flex min-h-11 flex-1 cursor-pointer items-center justify-center rounded-md font-display text-xl font-bold text-muted-foreground transition-colors duration-150 has-checked:bg-foreground has-checked:text-background has-focus-visible:outline-2 has-focus-visible:outline-offset-4 has-focus-visible:outline-foreground has-disabled:cursor-default has-disabled:opacity-40"
              >
                <input
                  type="radio"
                  name="unit"
                  className="absolute inset-0 cursor-pointer appearance-none outline-none disabled:cursor-default"
                  checked={unit === choice}
                  disabled={busy}
                  onChange={() => void chooseUnit(choice)}
                />
                {choice}
              </label>
            ))}
          </div>
        </fieldset>
      )}
      <div className="card flex flex-col gap-3 p-4">
        <p className="text-muted-foreground">
          Workouts are stored only on this device, so save a backup or export them to keep a copy.
        </p>
        <p className="text-muted-foreground">
          A backup can be restored on any phone. It has only the confirmed sets of finished
          workouts. Restoring only adds what is missing.
        </p>
        <Button
          type="button"
          disabled={backup === undefined || busy}
          onClick={(event) => void saveBackup(event.currentTarget)}
        >
          <Save aria-hidden />
          Save a backup
        </Button>
        {/* No "accept" on the input: phones may then grey out a backup whose type they don't
            know. It lies over the label, so that it takes the taps itself. */}
        <Button
          asChild
          variant="secondary"
          className={cn(
            'relative has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-foreground',
            busy && 'opacity-40 active:scale-100',
          )}
        >
          <label>
            <Upload aria-hidden />
            Restore a backup
            <input
              type="file"
              className="absolute inset-0 cursor-pointer opacity-0 disabled:cursor-default"
              disabled={busy}
              onChange={(event) => void restore(event.currentTarget)}
            />
          </label>
        </Button>
        <Button
          type="button"
          variant="secondary"
          disabled={rows === undefined || busy}
          onClick={(event) => void exportCsv(event.currentTarget)}
        >
          <Download aria-hidden />
          Export CSV
        </Button>
        {nothingTo && <p role="status">Nothing to {nothingTo} yet. Finish a workout first.</p>}
        {status && <p role="status">{status}</p>}
        {error && (
          <p role="alert" className="text-danger">
            {error}
          </p>
        )}
      </div>
    </div>
  )
}
