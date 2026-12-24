# Workout Tracker (SetGraph-style) — Design

## Intent
A personal app for logging gym workouts quickly between sets: pick an exercise, record weight and reps per set, and see progress per exercise over time. Used one-handed on a phone.

## Goals
- Log a typical set in about one tap (weight/reps pre-filled from last session).
- Per-exercise page showing recent sessions (sets × reps @ weight) and a progress chart of best set over time.
- Works offline, on any phone (iPhone or Android) via a home-screen-installable web app.
- User keeps their data: stored on device, CSV export.

## Non-goals (v1)
Workout plans/templates, social features, accounts, cross-device sync, native app store build.

## Anti-goals
Slow or cluttered logging (more taps than a paper notebook); data loss on browser/app close.

## Screens
- **Today:** "Start workout" button; last workout summary.
- **Workout:** add exercises; each exercise lists set rows (weight, reps), add/delete set, rest timer after confirming a set.
- **Exercise detail:** last 5 sessions, line chart of best set (estimated 1RM or top weight) over time.
- **History:** list/calendar of past workouts; tap to view/edit.
- **Exercises:** built-in common lifts plus custom ones.

## Approaches considered
1. **PWA (React + TypeScript + Vite, IndexedDB)** — chosen. One codebase, works on iOS and Android, fast to build, offline. Less native feel.
2. Native iOS (SwiftUI) — best feel and testable in the simulator, but iPhone only and slower to build.
3. React Native/Expo — cross-platform native, but heavier tooling for a single-user app.

## Decisions
- Stack (my call): React, TypeScript, Vite, Dexie (IndexedDB wrapper), a lightweight chart library (Recharts), vite-plugin-pwa.
- Data model: Exercise {id, name, custom}; Workout {id, date}; SetEntry {id, workoutId, exerciseId, weight, reps, order}.
- Weight unit: kg/lb setting, default kg (my call, changeable).
- Progress metric: best set per session by estimated 1RM (Epley), my call.

## Left to the builder
Visual styling, exact rest-timer defaults, built-in exercise list contents.
