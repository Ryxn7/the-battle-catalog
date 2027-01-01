import { useSyncExternalStore } from 'react'
import { useAuth } from '../lib/auth'
import { flushSaves, saveProblem, subscribeSaves } from '../lib/saveQueue'
import { SyncError } from './ui'

/**
 * Says so while edits are failing to save. It sits in the sticky header, so it
 * stays in view down a long page and after moving to another tab.
 */
export default function UnsavedNotice() {
  const userId = useAuth().session?.user.id
  const problem = useSyncExternalStore(subscribeSaves, () => saveProblem(userId))
  if (!problem) return null
  return (
    <div className="mx-auto max-w-6xl px-4 py-2 sm:px-6">
      <SyncError message={problem} onRetry={flushSaves} />
    </div>
  )
}
