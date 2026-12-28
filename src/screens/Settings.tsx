import { Download, Save, Upload } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { ScreenTitle } from '../components/ScreenTitle.tsx'
import { Button } from '../components/ui/button.tsx'
import * as repo from '../db/repo.ts'
import { useRead } from '../db/useRead.ts'
import { BackupError, backupFile, readBackup, type Backup } from '../lib/backup.ts'
import { toCsv } from '../lib/csv.ts'
import { localDay } from '../lib/format.ts'
import { saveFile } from '../lib/saveFile.ts'
import { cn } from '../lib/utils.ts'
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

function describeRestored({ added, skipped }: { added: number; skipped: number }) {
  if (added + skipped === 0) return 'Restored. There were no workouts in the backup.'
  const first =
    added === 0 ? 'No new workouts.' : `Added ${added} ${added === 1 ? 'workout' : 'workouts'}.`
  if (skipped === 0) return first
  return `${first} ${skipped} ${skipped === 1 ? 'was' : 'were'} already here.`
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
  const [restoring, setRestoring] = useState(false)
  const restoreInput = useRef<HTMLInputElement>(null)

  async function chooseUnit(choice: Unit) {
    try {
      await repo.setUnit(choice)
      setError(null)
    } catch {
      setError("Couldn't save the unit. Please try again.")
    }
  }

  /** Hands over what was read as a file. `failed` is the message if that goes wrong. */
  async function save<T>(data: T | null | undefined, toFile: (data: T) => File, failed: string) {
    try {
      if (!data) throw new Error('The data could not be read')
      await saveFile(toFile(data))
    } catch {
      if (data === null) setFailedReads((count) => count + 1)
      setError(failed)
    }
  }

  async function exportCsv() {
    setError(null)
    setStatus(rows?.length === 0 ? 'Nothing to export yet. Finish a workout first.' : null)
    if (rows?.length === 0) return
    await save(rows, csvFile, "Couldn't export your workouts. Please try again.")
  }

  async function saveBackup() {
    const nothing = backup && isEmpty(backup)
    setError(null)
    setStatus(nothing ? 'Nothing to back up yet. Finish a workout first.' : null)
    if (nothing) return
    const toFile = (data: Backup) => backupFile({ ...data, savedAt: Date.now() })
    await save(backup, toFile, "Couldn't save a backup. Please try again.")
  }

  async function restore(file: File | undefined) {
    if (!file) return
    setError(null)
    setStatus(null)
    setRestoring(true)
    try {
      setStatus(describeRestored(await repo.restoreBackup(await readBackup(file))))
    } catch (error) {
      setError(
        error instanceof BackupError
          ? error.message
          : "Couldn't restore the backup. Nothing was changed. Please try again.",
      )
    }
    setRestoring(false)
  }

  // Once restored: lets the same file be chosen again, and gives back the focus that
  // disabling the input took.
  const wasRestoring = useRef(false)
  useEffect(() => {
    if (wasRestoring.current && !restoring) {
      restoreInput.current!.value = ''
      if (document.activeElement === document.body) restoreInput.current!.focus()
    }
    wasRestoring.current = restoring
  }, [restoring])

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
                className="relative flex min-h-11 flex-1 cursor-pointer items-center justify-center rounded-md font-display text-xl font-bold text-muted-foreground transition-colors duration-150 has-checked:bg-foreground has-checked:text-background has-focus-visible:outline-2 has-focus-visible:outline-offset-4 has-focus-visible:outline-foreground"
              >
                <input
                  type="radio"
                  name="unit"
                  className="absolute inset-0 cursor-pointer appearance-none outline-none"
                  checked={unit === choice}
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
          A backup can be restored on any phone. Restoring only adds what is missing. A workout in
          progress isn't included.
        </p>
        <Button
          type="button"
          disabled={backup === undefined || restoring}
          onClick={() => void saveBackup()}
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
            restoring && 'opacity-40 active:scale-100',
          )}
        >
          <label>
            <Upload aria-hidden />
            Restore a backup
            <input
              ref={restoreInput}
              type="file"
              className="absolute inset-0 cursor-pointer opacity-0 disabled:cursor-default"
              disabled={restoring}
              onChange={(event) => void restore(event.target.files?.[0])}
            />
          </label>
        </Button>
        <Button
          type="button"
          variant="secondary"
          disabled={rows === undefined || restoring}
          onClick={() => void exportCsv()}
        >
          <Download aria-hidden />
          Export CSV
        </Button>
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
