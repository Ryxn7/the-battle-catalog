import { EmptyState, GhostButton } from './ui'

/** Shown when a tab's code can't be downloaded even after a reload. */
export default function PageLoadFailed() {
  return (
    <div className="space-y-4 text-center">
      <EmptyState>This page couldn&rsquo;t load. Check your connection and try again.</EmptyState>
      <GhostButton onClick={() => window.location.reload()}>Try again</GhostButton>
    </div>
  )
}
