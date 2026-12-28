import { useId, useState } from 'react'
import { cn } from '../lib/utils.ts'
import { Button } from './ui/button.tsx'

const LINES = 3
// More than fits on that many lines of a phone, so that no short note gets a button.
const LONG = 180

/** An exercise's note, to read only. A long one is cut to three lines until asked for. */
export function NotePreview({ note }: { note: string }) {
  const [isOpen, setIsOpen] = useState(false)
  const id = useId()
  const isLong = note.length > LONG || note.split('\n').length > LINES

  return (
    <div className="flex flex-col items-start px-1.5">
      <p
        id={id}
        className={cn(
          'w-full text-sm wrap-anywhere whitespace-pre-wrap',
          isLong && !isOpen && 'line-clamp-3',
        )}
      >
        {note}
      </p>
      {isLong && (
        <Button
          type="button"
          variant="ghost"
          className="-ml-1.5 min-h-11 px-1.5 text-sm text-muted-foreground"
          aria-expanded={isOpen}
          aria-controls={id}
          onClick={() => setIsOpen(!isOpen)}
        >
          {isOpen ? 'Show less' : 'Show more'}
        </Button>
      )}
    </div>
  )
}
