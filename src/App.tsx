import { HashRouter, Route, Routes } from 'react-router'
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
      <main>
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
    </HashRouter>
  )
}
