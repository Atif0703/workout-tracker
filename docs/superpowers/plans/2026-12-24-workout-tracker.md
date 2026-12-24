# Workout Tracker Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** An offline, installable phone web app for logging sets and reps and seeing progress per exercise.

**Architecture:** Pure functions (`src/lib`) do the maths and formatting; `src/db` is the only code touching IndexedDB; screens in `src/screens` read through Dexie live queries. Every edit is saved immediately, so closing the app never loses a set.

**Tech Stack:** React, TypeScript, Vite, Dexie + dexie-react-hooks, React Router (HashRouter), Recharts, vite-plugin-pwa, Vitest, Testing Library, fake-indexeddb.

**Spec:** `docs/superpowers/specs/2026-12-24-workout-tracker-design.md`

## Global Constraints

- All data stays on the device: no accounts, server or analytics.
- Weights are stored in kg; the kg/lb setting (default kg) affects input and display only. 1 kg = 2.20462 lb.
- Progress metric: best set per session by Epley estimated 1RM.
- Usable one-handed at 375px wide; tap targets at least 44px.
- The project folder gets its own git repo. Never commit to the parent repo in the home folder.
- npm package name is `workout-tracker` (the folder name contains a space).

## Review Focus

1. Blank, negative or non-numeric weight/reps: the set cannot be confirmed (Task 2).
2. Bodyweight exercise at 0 kg: accepted; the chart falls back to reps (Tasks 2, 5).
3. App closed mid-workout: reopening offers "Resume workout" with all sets intact (Task 4).
4. Exercise with no history: blank inputs and an empty-state message, not a broken chart (Tasks 4, 5).
5. Custom exercise names containing commas or quotes: CSV stays valid (Task 2).

## File Structure

- `src/types.ts`: shared types
- `src/lib/stats.ts`, `units.ts`, `csv.ts`, `validate.ts`: pure logic
- `src/db/db.ts`, `seed.ts`, `repo.ts`: schema, built-in exercises, reads and writes
- `src/screens/`: `Today`, `Workout`, `ExerciseDetail`, `History`, `Exercises`, `Settings`
- `src/components/`: `SetRow`, `RestTimer`, `ProgressChart`, `NavBar`
- Tests sit beside each file as `*.test.ts(x)`

---

### Task 1: Project setup

**Files:** Create Vite scaffold, `vite.config.ts`, `src/test/setup.ts`, `src/App.tsx`, `src/components/NavBar.tsx`, `src/App.test.tsx`

**Interfaces:** Produces routes `/`, `/workout/:id`, `/history`, `/exercises`, `/exercises/:id`, `/settings`.

- [ ] Run `git init` in the project folder; confirm `git rev-parse --show-toplevel` prints the project folder.
- [ ] Scaffold the Vite `react-ts` template, keeping `docs/`; install the stack above; add a `test` script running `vitest run`; load `fake-indexeddb/auto` and jest-dom in the test setup.
- [ ] Write a failing test: `App` renders nav links named "Today", "History", "Exercises", "Settings".
- [ ] Implement `App` and `NavBar` with placeholder screens. Run `npm test` and `npm run build`; both pass.
- [ ] Commit.

### Task 2: Pure logic

**Files:** Create `src/types.ts`, `src/lib/{stats,units,csv,validate}.ts` and their tests

**Interfaces:** Produces:

```ts
type Unit = 'kg' | 'lb'
interface Exercise { id: number; name: string; custom: boolean }
interface Workout { id: number; startedAt: number; finishedAt: number | null }
interface SetEntry { id: number; workoutId: number; exerciseId: number; weightKg: number; reps: number; order: number; done: boolean }
interface Session { workoutId: number; date: number; sets: SetEntry[] }

estimate1RM(weightKg: number, reps: number): number
bestSet(sets: SetEntry[]): SetEntry | null
progressSeries(sessions: Session[]): { metric: 'e1rm' | 'reps'; points: { date: number; value: number }[] }
toDisplay(kg: number, unit: Unit): number   // rounded to 1 decimal
toKg(value: number, unit: Unit): number     // not rounded
parseSet(weight: string, reps: string): { weight: number; reps: number } | null
toCsv(rows: { date: number; exercise: string; set: number; weightKg: number; reps: number }[]): string
```

- [ ] Write failing tests:

```ts
expect(estimate1RM(100, 1)).toBe(100)            // one rep is the actual max
expect(estimate1RM(100, 10)).toBeCloseTo(133.33) // w * (1 + reps / 30)
expect(bestSet([])).toBeNull()
expect(toDisplay(toKg(135, 'lb'), 'lb')).toBe(135)
expect(parseSet('', '8')).toBeNull()
expect(parseSet('-5', '8')).toBeNull()
expect(parseSet('60', '0')).toBeNull()
expect(parseSet('60', '8.5')).toBeNull()
expect(parseSet('0', '12')).toEqual({ weight: 0, reps: 12 })
expect(parseSet('62,5', '8')).toEqual({ weight: 62.5, reps: 8 })
```

- [ ] Add tests: `bestSet` breaks a 1RM tie by more reps; `progressSeries` sorts oldest first and uses metric `reps` (highest reps) only when every set is 0 kg; `toCsv` starts with `date,exercise,set,weight_kg,reps`, writes local dates as `YYYY-MM-DD`, and quotes `Press, "strict"` as `"Press, ""strict"""`.
- [ ] Implement, run `npm test`, commit.

### Task 3: Storage

**Files:** Create `src/db/{db,seed,repo}.ts`, `src/db/repo.test.ts`

**Interfaces:** Consumes Task 2 types. Produces:

```ts
startWorkout(): Promise<number>            // returns the active workout's id if one exists
finishWorkout(id: number): Promise<void>   // removes sets not done; deletes the workout if none remain
getActiveWorkout(): Promise<Workout | undefined>
deleteWorkout(id: number): Promise<void>   // also deletes its sets
addExerciseToWorkout(workoutId: number, exerciseId: number): Promise<void>
addSet(workoutId: number, exerciseId: number): Promise<number>
updateSet(id: number, patch: Partial<Pick<SetEntry, 'weightKg' | 'reps' | 'done'>>): Promise<void>
deleteSet(id: number): Promise<void>
getSessions(exerciseId: number, limit?: number): Promise<Session[]>  // finished workouts, done sets, newest first
addExercise(name: string): Promise<number> // trims; rejects blank or case-insensitive duplicate
getUnit(): Promise<Unit>
setUnit(unit: Unit): Promise<void>
exportRows(): Promise<Parameters<typeof toCsv>[0]>
```

- [ ] Write failing tests for every comment above, plus: `addExerciseToWorkout` copies the last session's sets as `done: false`, or adds one set with weight 0 and reps 0 when there is no history; `addSet` copies the previous set in the same workout; seeding twice creates no duplicates.
- [ ] Implement. Seed on Dexie's `populate` event with about 30 common lifts across chest, back, legs, shoulders, arms and core, including Bench Press, Squat, Deadlift, Overhead Press, Barbell Row and Pull-up.
- [ ] Run `npm test`, commit.

### Task 4: Logging a workout

**Files:** Create `src/screens/{Today,Workout}.tsx`, `src/components/{SetRow,RestTimer}.tsx` and tests

**Interfaces:** Consumes the Task 3 repo and `parseSet`, `toDisplay`, `toKg`. Produces `<RestTimer startedAt={number | null} seconds={90} />`.

- [ ] Write failing tests:
  - Today shows "Start workout", or "Resume workout" when one is active, and a summary of the last finished workout.
  - Adding an exercise with history shows last session's numbers; one tap on "Confirm set 1" saves it as done.
  - With no history, inputs are blank and Confirm is disabled until `parseSet` succeeds.
  - Remounting the Workout screen keeps every set.
  - In lb mode, entering 135 stores about 61.23 kg and still shows 135.
  - Confirming a set starts a 90-second countdown based on timestamps, so it stays correct after the phone locks; it can be dismissed.
- [ ] Implement. Weight input uses `inputMode="decimal"`, reps uses `inputMode="numeric"`. Include add set, delete set, and "Finish workout".
- [ ] Run `npm test`, commit.

### Task 5: Exercises and progress chart

**Files:** Create `src/screens/{Exercises,ExerciseDetail}.tsx`, `src/components/ProgressChart.tsx` and tests

**Interfaces:** Consumes `getSessions`, `addExercise`, `progressSeries`. Produces `<ProgressChart series={ReturnType<typeof progressSeries>} unit={Unit} />`.

- [ ] Write failing tests:
  - Exercises filters by search text and adds a custom exercise; a duplicate shows an error message.
  - Detail lists the last 5 sessions; three sets of 8 at 60 kg read `3 × 8 @ 60 kg`, and mixed sets are listed individually.
  - No history shows "No sets logged yet" and no chart; one session shows a single visible point.
  - The chart title is "Estimated 1RM (kg)", or "Best reps" for bodyweight exercises.
- [ ] Load the `dataviz` skill, then implement. The chart uses all sessions; only the list is limited to 5.
- [ ] Run `npm test`, commit.

### Task 6: History, settings and export

**Files:** Create `src/screens/{History,Settings}.tsx` and tests

**Interfaces:** Consumes `deleteWorkout`, `getUnit`, `setUnit`, `exportRows`, `toCsv`.

- [ ] Write failing tests:
  - History lists finished workouts newest first; tapping one opens it in the Workout screen, where edits save without making it active again.
  - Deleting a workout asks for confirmation first.
  - Switching to lb changes displayed weights but not stored values.
  - "Export CSV" downloads `workouts-YYYY-MM-DD.csv`.
- [ ] Implement, run `npm test`, commit.

### Task 7: Install, offline use and final check

**Files:** Modify `vite.config.ts`, `index.html`, `src/main.tsx`; create `public/` icons and `README.md`

- [ ] Configure vite-plugin-pwa: name "Workout Tracker", `display: standalone`, `registerType: 'autoUpdate'`, 192px and 512px icons, an apple-touch-icon, all build assets precached. Call `navigator.storage.persist()` at startup to reduce the risk of the browser clearing data.
- [ ] Run `npm test` and `npm run build`; both pass.
- [ ] In a 375px-wide browser on the production build: log a workout, finish it, log a second one with pre-filled numbers, check the chart shows two points, reload mid-workout, then stop the server and confirm the app still opens.
- [ ] README: how to run it, and that installing on a phone needs the app hosted over HTTPS. Commit.

### Task 8: Redesign (runs after Task 6 and before Task 7)

Added 2026-12-24 at the user's request: a solid front end built with modern libraries. Look: "Bold gym" (dark, large numbers, lime accent).

**Files:** Modify `vite.config.ts`, `tsconfig*.json`, `src/index.css`, `src/screens/*`, `src/components/*`; create `components.json`, `src/lib/utils.ts`, `src/components/ui/*`, `src/components/ConfirmDialog.tsx`

**Interfaces:** Consumes every existing screen and repo function unchanged. Produces theme tokens in `src/index.css` and `useConfirm(): (options: { title: string; description?: string; confirmLabel: string; destructive?: boolean }) => Promise<boolean>`.

- [ ] Add Tailwind CSS v4 (`@tailwindcss/vite`), shadcn/ui (only the components used), `lucide-react` icons and Motion. No other UI library.
- [ ] Define the theme once as CSS variables: background `#0d0d0f`, surface `#19191d`, raised `#26262c`, text `#f5f5f5`, muted text `#a0a0a8`, accent `#c6f135`, text on accent `#14180a`. Dark only.
- [ ] Write failing tests for `useConfirm` (confirm, cancel, Escape, focus returns), then replace every `window.confirm` with it. Queued set deletions still ask one at a time.
- [ ] Restyle Today, Workout, History, Exercises, ExerciseDetail, Settings, the nav bar (icon and label), the rest timer and the chart. Set numbers are large; exercises sit in cards; a confirmed set is unmistakable.
- [ ] Add small Motion transitions: set confirmed, set added or removed, dialog and picker opening. All respect reduced motion and never delay input or saving.
- [ ] Remove the CSS that Tailwind replaces. Behaviour, accessible names, 44px targets and 16px input text stay as they are.
- [ ] Run `npm test`, `npm run build` and `npm run lint`; check every screen at 320px, 375px and desktop width. Commit.
