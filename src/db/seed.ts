/** Names of the exercises a new database starts with. */
export const BUILT_IN_EXERCISES = [
  // Chest
  'Bench Press',
  'Incline Bench Press',
  'Dumbbell Bench Press',
  'Chest Fly',
  'Push-up',
  'Dip',
  // Back
  'Deadlift',
  'Barbell Row',
  'Dumbbell Row',
  'Pull-up',
  'Chin-up',
  'Lat Pulldown',
  'Seated Cable Row',
  // Legs
  'Squat',
  'Front Squat',
  'Romanian Deadlift',
  'Leg Press',
  'Lunge',
  'Leg Extension',
  'Leg Curl',
  'Calf Raise',
  'Hip Thrust',
  // Shoulders
  'Overhead Press',
  'Lateral Raise',
  'Face Pull',
  // Arms
  'Barbell Curl',
  'Dumbbell Curl',
  'Hammer Curl',
  'Triceps Pushdown',
  'Skull Crusher',
  // Core
  'Plank',
  'Hanging Leg Raise',
  'Cable Crunch',
]

/** Routines to begin with, each of built-in exercises. */
export const EXAMPLE_ROUTINES = [
  {
    name: 'Push day',
    exercises: [
      'Bench Press',
      'Overhead Press',
      'Incline Bench Press',
      'Lateral Raise',
      'Triceps Pushdown',
    ],
  },
  {
    name: 'Pull day',
    exercises: ['Deadlift', 'Pull-up', 'Barbell Row', 'Face Pull', 'Barbell Curl'],
  },
  {
    name: 'Leg day',
    exercises: ['Squat', 'Romanian Deadlift', 'Leg Press', 'Leg Curl', 'Calf Raise'],
  },
]
