import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import * as repo from '../db/repo.ts'
import { localDay, toCsv } from '../lib/csv.ts'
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
    <div className="settings">
      <h1>Settings</h1>
      {unit && (
        <fieldset>
          <legend>Weight unit</legend>
          {UNITS.map((choice) => (
            <label key={choice}>
              <input
                type="radio"
                name="unit"
                checked={unit === choice}
                onChange={() => void chooseUnit(choice)}
              />
              {choice}
            </label>
          ))}
        </fieldset>
      )}
      <button
        type="button"
        className="primary"
        disabled={rows === undefined}
        onClick={() => void exportCsv()}
      >
        Export CSV
      </button>
      {nothing && rows?.length === 0 && (
        <p role="status">Nothing to export yet. Finish a workout first.</p>
      )}
      {error && (
        <p role="alert" className="field-error">
          {error}
        </p>
      )}
      <p className="muted">
        Workouts are stored only on this device, so export them to keep a copy.
      </p>
    </div>
  )
}
