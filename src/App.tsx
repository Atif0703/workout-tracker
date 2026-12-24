import { HashRouter, Route, Routes } from 'react-router'
import { AppProviders } from './components/AppProviders.tsx'
import { NavBar } from './components/NavBar.tsx'
import { ExerciseDetail } from './screens/ExerciseDetail.tsx'
import { Exercises } from './screens/Exercises.tsx'
import { History } from './screens/History.tsx'
import { Settings } from './screens/Settings.tsx'
import { Today } from './screens/Today.tsx'
import { Workout } from './screens/Workout.tsx'

export default function App() {
  return (
    <HashRouter>
      <AppProviders>
        <main className="mx-auto max-w-2xl pt-[calc(1.25rem+env(safe-area-inset-top))] pr-[calc(var(--gutter)+env(safe-area-inset-right))] pb-[calc(var(--nav-height)+1.25rem+env(safe-area-inset-bottom))] pl-[calc(var(--gutter)+env(safe-area-inset-left))]">
          <Routes>
            <Route path="/" element={<Today />} />
            <Route path="/workout/:id" element={<Workout />} />
            <Route path="/history" element={<History />} />
            <Route path="/exercises" element={<Exercises />} />
            <Route path="/exercises/:id" element={<ExerciseDetail />} />
            <Route path="/settings" element={<Settings />} />
          </Routes>
        </main>
        <NavBar />
      </AppProviders>
    </HashRouter>
  )
}
