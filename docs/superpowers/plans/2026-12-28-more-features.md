# Backup, Routines, Comparison, Notes and Calendar: Design and Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development to implement this plan task-by-task.

**Goal:** Let people restore their data on another phone, start a saved routine in one tap, see how each set compares with last time, keep notes on exercises, and see training days on a calendar.

**Architecture:** As before: pure logic in `src/lib`, `src/db` the only code touching IndexedDB, screens reading through `useRead`.

## Global Constraints

- The app is live and people have data in database version 1. Version 2 only adds to it; no existing record may be changed or lost by the upgrade.
- All data stays on the device: no accounts, server or analytics. No new dependencies.
- Weights are stored in kg; the kg/lb setting affects input and display only.
- Every edit is saved immediately. A failed save says so and keeps what was typed.
- Usable one-handed at 375px and at 320px; tap targets at least 44px, input text at least 16px.
- Existing look: near-black, lime for the main action and positive progress, `card`, `heading` and `field` classes, `src/components/ui`. Never colour alone. Reduced motion respected.
- Destructive actions ask through `useConfirm`. Double-tap protection is app-wide (`DoubleTapProvider`).
- Plain, short English.

## Design

**Backup and restore.** Settings gets "Save a backup" and "Restore a backup" beside Export CSV. A backup is a JSON file, `workout-tracker-backup-YYYY-MM-DD.json`, holding finished workouts with their done sets, exercises used or custom, their notes, routines, and the unit. Exercises are referred to by name, not id, because ids differ between phones. The workout in progress is left out, and the screen says so.
Restoring only adds: a workout with the same start time is skipped, exercises are matched by trimmed, case-insensitive name, routines by name, a note is only filled in where there is none, and the unit is left alone unless the app has no workouts yet. So nothing is deleted or overwritten, and restoring twice changes nothing. It is one transaction: all or nothing. The whole file is checked before anything is written. The result is stated: "Added 12 workouts. 3 were already here."
Rejected: replacing everything (can destroy data), and reading CSV (ambiguous, and has no routines or notes).

**Routines.** A named, ordered list of exercises. Today lists them below the main button; tapping one starts a workout with all its exercises, each filled in from last time. While a workout is in progress they cannot be started. A routine can be created, renamed, reordered, edited and deleted. With none, Today offers "New routine" and "Add examples": Push day, Pull day and Leg day, from built-in exercises.

**Comparison.** On the workout screen each exercise shows its last session ("Last time, 19 Dec: 3 × 5 @ 100 kg"), and each confirmed set its difference from the same-numbered set then: "+2.5 kg", "+1 rep", "−2.5 kg, +2 reps" or "Same as last time". Nothing is shown without a matching set. Last time means the newest finished workout that started before this one.

**Notes.** One free-text note per exercise, such as seat height, edited on the exercise screen and shown on the workout screen.

**Calendar.** History starts with a month calendar that marks days with a finished workout, with previous and next month buttons. Tapping a marked day shows only that day's workouts, with a way back to all. Days are the device's local days.

## Review Focus

1. A version 1 database with an active workout upgrades with every record intact.
2. A damaged, foreign, huge or newer-version backup file is refused with a clear message and changes nothing.
3. Restoring on a phone whose exercise ids differ attaches sets to the right exercises.
4. A routine containing an exercise that is already in it, or no longer exists, still starts.
5. Comparison in lb does not show rounding noise such as "+0.01 lb"; daylight-saving days and months starting on any weekday lay out correctly.

---

### Task 1: Storage, backup and restore

**Files:** modify `src/types.ts`, `src/db/db.ts`, `src/db/repo.ts`, `src/screens/Settings.tsx`, `README.md`; create `src/lib/backup.ts`. Tests beside each.

**Interfaces (produced):**
- `interface Routine { id: number; name: string; exerciseIds: number[] }`; `Exercise` gains `note?: string`
- `db.version(2).stores({ routines: '++id' })`, keeping version 1 as it is
- `lib/backup.ts`: `interface Backup { app: 'workout-tracker'; format: 1; savedAt: number; unit: Unit; exercises: { name: string; custom: boolean; note?: string }[]; routines: { name: string; exercises: string[] }[]; workouts: { startedAt: number; finishedAt: number; sets: { exercise: string; weightKg: number; reps: number }[] }[] }`; `parseBackup(text: string): Backup`, which throws `BackupError` with a message for the user
- `repo.createBackup(): Promise<Backup>`; `repo.restoreBackup(backup: Backup): Promise<{ added: number; skipped: number }>` (workouts)
- `repo.setExerciseNote(id: number, note: string): Promise<void>`; blank removes it
- `repo.listRoutines(): Promise<Routine[]>` alphabetical; `getRoutine(id)`; `saveRoutine(routine: { id?: number; name: string; exerciseIds: number[] }): Promise<number>`, refusing a blank or taken name with `RoutineNameError`; `deleteRoutine(id)`; `addExampleRoutines(): Promise<void>`
- `repo.startWorkout(routineId?: number): Promise<number>`: an active workout is returned unchanged; missing exercises are skipped

- [ ] Failing tests first: upgrade from a real version 1 database with an active and a finished workout; round trip into an empty database and into one with different exercise ids; restoring twice; a failure half-way leaves nothing; each kind of bad file; routines and notes; starting from a routine
- [ ] Implement, then the Settings controls: result and error messages announced, the same file can be chosen again
- [ ] Full suite, build, lint; commit

### Task 2: Routines

**Files:** modify `src/App.tsx` (routes `/routines/new`, `/routines/:id`), `src/screens/Today.tsx`; create `src/screens/RoutineEditor.tsx`. Reuse `ExercisePicker`.

- [ ] Failing tests first: start from a routine; examples; create, rename, reorder with up and down buttons, remove an exercise, delete with confirmation; name errors; a missing routine; leaving with unsaved changes asks first
- [ ] Implement; full suite, build, lint; commit

### Task 3: Comparison, notes and calendar

**Files:** modify `src/screens/Workout.tsx`, `ExerciseDetail.tsx`, `History.tsx`, `src/components/SetRow.tsx`; create `src/lib/compare.ts`, `src/lib/calendar.ts`, `src/components/MonthCalendar.tsx`, `src/components/ExerciseNote.tsx`.

**Interfaces:** `compareSets(now, before, unit): string | null` for `{ weightKg, reps }`; `monthGrid(year, month, firstDay): (string | null)[][]` of local days as YYYY-MM-DD.

- [ ] Failing tests first: every comparison wording in kg and lb; editing an old workout compares with the one before it, not a later one; notes saved on blur and when leaving; the grid across month lengths, leap years and daylight saving; choosing a day, and deleting its last workout
- [ ] Implement; full suite, build, lint; commit
