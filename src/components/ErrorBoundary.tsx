import { Component, type ReactNode } from 'react'
import { ReadError } from '../db/repo.ts'
import * as reload from '../lib/reload.ts'
import { ScreenTitle } from './ScreenTitle.tsx'
import { Button } from './ui/button.tsx'

interface Props {
  /** A new value, as on going to another screen, tries again. */
  resetKey: string
  children: ReactNode
}

interface State {
  resetKey: string
  failure: { error: unknown } | null
}

/** Shows a message in place of what is inside it once that has failed. */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { resetKey: this.props.resetKey, failure: null }

  static getDerivedStateFromError(error: unknown): Partial<State> {
    return { failure: { error } }
  }

  static getDerivedStateFromProps({ resetKey }: Props, state: State): State | null {
    return resetKey === state.resetKey ? null : { resetKey, failure: null }
  }

  render() {
    const { failure } = this.state
    return failure ? <Failure error={failure.error} /> : this.props.children
  }
}

function describe(error: unknown) {
  if (!(error instanceof ReadError)) {
    return 'This screen stopped working. Reloading the app may help.'
  }
  // Nothing is known about the data in a database that can't be opened.
  return error.wasOpen
    ? "Couldn't read your workouts. Your data is still on this device."
    : "Couldn't read your workouts. Reloading the app may help."
}

function Failure({ error }: { error: unknown }) {
  return (
    <div className="flex flex-col gap-4">
      <ScreenTitle>Something went wrong</ScreenTitle>
      <p role="alert">{describe(error)}</p>
      <Button type="button" className="self-start" onClick={() => reload.reloadPage()}>
        Reload
      </Button>
    </div>
  )
}
