import { useCallback, useEffect, useRef, useState } from 'react'
import { useAuth } from '../lib/auth'
import type { saveQueues } from '../lib/saveQueue'

export interface SyncedTable<K, V> {
  /** Used in "Failed to load ...". */
  label: string
  load: () => Promise<{ data: Map<K, V>; error: null } | { data: null; error: { message: string } }>
  queueFor: ReturnType<typeof saveQueues<K, V>>
}

/** Supabase answers with at most this many rows, without saying it left some out. */
const PAGE = 1000

/** Reads every row of a query, a page at a time. `page` must have a stable order. */
export async function loadAll<R>(
  page: (from: number, to: number) => PromiseLike<{ data: R[] | null; error: { message: string } | null }>,
): Promise<{ data: R[]; error: null } | { data: null; error: { message: string } }> {
  const all: R[] = []
  for (;;) {
    const { data, error } = await page(all.length, all.length + PAGE - 1)
    if (error) return { data: null, error }
    const rows = data ?? []
    all.push(...rows)
    if (rows.length < PAGE) return { data: all, error: null }
  }
}

/**
 * This user's rows of one table: loaded once, edited optimistically, saved
 * through the table's queue.
 *
 * Edits are ignored until the load has succeeded. A save is built from what is
 * on screen, so accepting one over a missing load would replace the stored row
 * with defaults.
 *
 * `table` must be a module-level constant.
 */
export function useSyncedMap<K, V>(table: SyncedTable<K, V>) {
  // The id, not the session: Supabase issues a new session object on every
  // token refresh, and reloading then would drop edits made since.
  const userId = useAuth().session?.user.id
  const [values, setValues] = useState<ReadonlyMap<K, V>>(new Map())
  const [loadError, setLoadError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [attempt, setAttempt] = useState(0)
  /** What is on screen, or null while there is nothing safe to edit. */
  const latest = useRef<ReadonlyMap<K, V> | null>(null)

  useEffect(() => {
    if (!userId) return
    let cancelled = false
    const queue = table.queueFor(userId)
    // A save still running now may finish before the load answers with the
    // older row, so remember its value too.
    const unsavedAtStart = queue.unsaved()
    setLoading(true)
    setLoadError(null)
    void table
      .load()
      .catch((e: unknown) => ({
        data: null,
        error: { message: e instanceof Error ? e.message : String(e) },
      }))
      .then(({ data, error }) => {
        if (cancelled) return
        if (error) {
          setLoadError(`Failed to load ${table.label}: ${error.message}`)
        } else {
          const loaded = new Map([...data!, ...unsavedAtStart, ...queue.unsaved()])
          latest.current = loaded
          setValues(loaded)
        }
        setLoading(false)
      })
    return () => {
      cancelled = true
      latest.current = null
      setValues(new Map())
    }
  }, [userId, table, attempt])

  const edit = useCallback(
    (change: (current: ReadonlyMap<K, V>) => [K, V][]) => {
      if (!userId || !latest.current) return
      const changes = change(latest.current)
      const next = new Map([...latest.current, ...changes])
      latest.current = next
      setValues(next)
      table.queueFor(userId).put(changes)
    },
    [userId, table],
  )

  const retryLoad = useCallback(() => setAttempt((n) => n + 1), [])

  return { values, edit, loading, loadError, retryLoad }
}
