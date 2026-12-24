import type { ReactNode } from 'react'

interface Props {
  search: string
  onSearch: (search: string) => void
  /** The "+" button was pressed. */
  onNew: () => void
  /** Anything else for the same row. */
  children?: ReactNode
}

export function ExerciseSearch({ search, onSearch, onNew, children }: Props) {
  return (
    <div className="exercise-search">
      <input
        type="search"
        aria-label="Search exercises"
        placeholder="Search exercises"
        value={search}
        onChange={(event) => onSearch(event.target.value)}
      />
      <button
        type="button"
        className="primary new-exercise"
        aria-label="New exercise"
        onClick={onNew}
      >
        +
      </button>
      {children}
    </div>
  )
}
