import { useState } from 'react'
import { createHashRouter, Route, RouterProvider, Routes, useLocation } from 'react-router'
import { AppProviders } from './components/AppProviders.tsx'
import { ErrorBoundary } from './components/ErrorBoundary.tsx'
import { NavBar } from './components/NavBar.tsx'
import { OpenDatabase } from './components/OpenDatabase.tsx'
import { UnsavedNotes } from './components/UnsavedNotes.tsx'
import { ExerciseDetail } from './screens/ExerciseDetail.tsx'
import { Exercises } from './screens/Exercises.tsx'
import { History } from './screens/History.tsx'
import { RoutineEditor } from './screens/RoutineEditor.tsx'
import { Settings } from './screens/Settings.tsx'
import { Today } from './screens/Today.tsx'
import { Workout } from './screens/Workout.tsx'

/** The screen for the current address, or a message if it fails. */
function Screens() {
  const { key: visit } = useLocation()

  return (
    <ErrorBoundary resetKey={visit}>
      <OpenDatabase attempt={visit} />
      <Routes>
        <Route path="/" element={<Today />} />
        <Route path="/workout/:id" element={<Workout />} />
        <Route path="/history" element={<History />} />
        <Route path="/exercises" element={<Exercises />} />
        <Route path="/exercises/:id" element={<ExerciseDetail />} />
        <Route path="/routines/new" element={<RoutineEditor />} />
        <Route path="/routines/:id" element={<RoutineEditor />} />
        <Route path="/settings" element={<Settings />} />
      </Routes>
    </ErrorBoundary>
  )
}

function Layout() {
  return (
    <AppProviders>
      <main className="mx-auto max-w-2xl pt-[calc(1.25rem+env(safe-area-inset-top))] pr-[calc(var(--gutter)+env(safe-area-inset-right))] pb-[calc(var(--nav-height)+1.25rem+env(safe-area-inset-bottom))] pl-[calc(var(--gutter)+env(safe-area-inset-left))]">
        <UnsavedNotes />
        <Screens />
      </main>
      <NavBar />
    </AppProviders>
  )
}

export default function App() {
  // Not a HashRouter, which has no way to hold up leaving a screen: see useLeaveQuestion.
  const [router] = useState(() => createHashRouter([{ path: '*', element: <Layout /> }]))
  return <RouterProvider router={router} />
}
