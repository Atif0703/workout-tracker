import { useLiveQuery } from 'dexie-react-hooks'
import { Download } from 'lucide-react'
import { useState } from 'react'
import { ScreenTitle } from '../components/ScreenTitle.tsx'
import { Button } from '../components/ui/button.tsx'
import * as repo from '../db/repo.ts'
import { toCsv } from '../lib/csv.ts'
import { localDay } from '../lib/format.ts'
import { saveFile } from '../lib/saveFile.ts'
import type { Unit } from '../types.ts'

const UNITS: Unit[] = ['kg', 'lb']
// Makes Excel read the file as UTF-8, so accented names survive.
const BYTE_ORDER_MARK = '\uFEFF'

/** Null if the data could not be read. */
const loadRows = () => repo.exportRows().catch(() => null)

export function Settings() {
  const unit = useLiveQuery(repo.getUnit)
  // Read ahead of the tap: iOS only allows sharing straight from one.
  // Counts the reads that failed, so that the next tap has a fresh one.
  const [failedReads, setFailedReads] = useState(0)
  const rows = useLiveQuery(loadRows, [failedReads])
  const [error, setError] = useState<string | null>(null)
  const [nothing, setNothing] = useState(false)

  async function chooseUnit(choice: Unit) {
    try {
      await repo.setUnit(choice)
      setError(null)
    } catch {
      setError("Couldn't save the unit. Please try again.")
    }
  }

  async function exportCsv() {
    setError(null)
    setNothing(rows?.length === 0)
    if (rows?.length === 0) return
    try {
      if (!rows) throw new Error('The workouts could not be read')
      const name = `workouts-${localDay(Date.now())}.csv`
      const type = 'text/csv;charset=utf-8'
      await saveFile(new File([BYTE_ORDER_MARK, toCsv(rows)], name, { type }))
    } catch {
      if (rows === null) setFailedReads((count) => count + 1)
      setError("Couldn't export your workouts. Please try again.")
    }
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
          Workouts are stored only on this device, so export them to keep a copy.
        </p>
        <Button type="button" disabled={rows === undefined} onClick={() => void exportCsv()}>
          <Download aria-hidden />
          Export CSV
        </Button>
        {nothing && rows?.length === 0 && (
          <p role="status">Nothing to export yet. Finish a workout first.</p>
        )}
        {error && (
          <p role="alert" className="text-danger">
            {error}
          </p>
        )}
      </div>
    </div>
  )
}
