import { Plus, Search } from 'lucide-react'
import type { ReactNode } from 'react'
import { Button } from './ui/button.tsx'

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
    <div className="flex gap-2">
      <div className="relative min-w-0 flex-1">
        <Search
          aria-hidden
          className="pointer-events-none absolute top-3.5 left-3 size-5 text-muted-foreground"
        />
        <input
          type="search"
          className="field w-full pl-10"
          aria-label="Search exercises"
          placeholder="Search exercises"
          value={search}
          onChange={(event) => onSearch(event.target.value)}
        />
      </div>
      <Button type="button" size="icon" aria-label="New exercise" onClick={onNew}>
        <Plus aria-hidden strokeWidth={3} className="size-6" />
      </Button>
      {children}
    </div>
  )
}
