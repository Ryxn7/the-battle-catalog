import { Component, type ReactNode } from 'react'
import { reportError } from '../lib/errorReports'
import ReportProblem from './ReportProblem'
import { EmptyState, GhostButton } from './ui'

/**
 * Without this, one error while drawing leaves the whole screen blank. Around a
 * single tab it keeps the header, so the other tabs stay within reach.
 */
export default class CrashGuard extends Component<{ children: ReactNode }, { crashed: boolean }> {
  state = { crashed: false }

  static getDerivedStateFromError() {
    return { crashed: true }
  }

  componentDidCatch(error: unknown) {
    void reportError('crash', error)
  }

  render() {
    if (!this.state.crashed) return this.props.children
    return (
      <div role="alert" className="mx-auto max-w-6xl space-y-4 px-4 py-9 text-center">
        <EmptyState>Something went wrong on this page. Reloading usually fixes it.</EmptyState>
        <div className="flex justify-center gap-3">
          <GhostButton onClick={() => window.location.reload()}>Reload</GhostButton>
          <ReportProblem />
        </div>
      </div>
    )
  }
}
