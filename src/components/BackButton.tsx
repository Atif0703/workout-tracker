import { ChevronLeft } from 'lucide-react'
import { Button } from './ui/button.tsx'
import { useGoBack } from './useGoBack.ts'

/** Returns to the previous screen, or to `fallback` when this one was opened directly. */
export function BackButton({ fallback, disabled }: { fallback: string; disabled?: boolean }) {
  const goBack = useGoBack(fallback)

  return (
    <Button
      variant="ghost"
      className="-mt-2 -mb-2 -ml-2 self-start pr-3 pl-1"
      disabled={disabled}
      onClick={goBack}
      type="button"
    >
      <ChevronLeft aria-hidden className="size-6" />
      Back
    </Button>
  )
}
