import { useCallback, useEffect, useRef, useState } from 'react'
import { useAuth } from '../lib/auth'
import type { saveQueues } from '../lib/saveQueue'

/** `E` is what an edit holds: the whole value, or only the columns it changes. */
export interface SyncedTable<K, V, E = V> {
  /** Used in "Failed to load ...". */
  label: string
  load: () => Promise<{ data: Map<K, V>; error: null } | { data: null; error: { message: string } }>
  queueFor: ReturnType<typeof saveQueues<K, E>>
  /** The value after an edit. `current` is undefined when nothing is stored. */
  apply: (current: V | undefined, edit: E, key: K) => V
}

/** `apply` for tables whose edits hold the whole value. */
export const replace = <V>(_: V | undefined, edit: V): V => edit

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

function withEdits<K, V, E>(
  table: SyncedTable<K, V, E>,
  values: ReadonlyMap<K, V>,
  edits: [K, E][],
): ReadonlyMap<K, V> {
  const next = new Map(values)
  for (const [k, e] of edits) next.set(k, table.apply(next.get(k), e, k))
  return next
}

/** Switching tabs fires several events at once, and sometimes rapidly. */
const REFRESH_GAP = 5_000

/**
 * This user's rows of one table: loaded on opening and again on coming back to
 * the tab (another device may have changed them), edited optimistically, saved
 * through the table's queue.
 *
 * Edits are ignored until the first load has succeeded. Until then the screen
 * shows defaults, and an edit made from those would replace what is stored.
 *
 * `table` must be a module-level constant.
 */
export function useSyncedMap<K, V, E>(table: SyncedTable<K, V, E>) {
  // The id, not the session: Supabase issues a new session object on every
  // token refresh, and reloading then would drop edits made since.
  const userId = useAuth().session?.user.id
  const [values, setValues] = useState<ReadonlyMap<K, V>>(new Map())
  const [loadError, setLoadError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [attempt, setAttempt] = useState(0)
  /** What is on screen, or null while there is nothing safe to edit. */
  const latest = useRef<ReadonlyMap<K, V> | null>(null)
  /** Edits the running load may have missed. */
  const sinceLoadBegan = useRef<[K, E][] | null>(null)

  useEffect(() => {
    if (!userId) return
    let cancelled = false
    let running = false
    let startedAt = 0
    const queue = table.queueFor(userId)

    const load = async () => {
      running = true
      startedAt = Date.now()
      // A save still running now, or started during the load, may finish before
      // the load answers with the older row. So put all of them back on top.
      const edits = queue.unsaved()
      sinceLoadBegan.current = edits
      const { data, error } = await table.load().catch((e: unknown) => ({
        data: null,
        error: { message: e instanceof Error ? e.message : String(e) },
      }))
      running = false
      if (cancelled) return
      if (!error) {
        latest.current = withEdits(table, data!, edits)
        setValues(latest.current)
      } else if (!latest.current) {
        setLoadError(`Failed to load ${table.label}: ${error.message}`)
      }
      // A failed refresh keeps what is on screen. The next one may work.
      sinceLoadBegan.current = null
      setLoading(false)
    }
    const refresh = () => {
      if (document.visibilityState === 'hidden' || running || !latest.current) return
      if (Date.now() - startedAt >= REFRESH_GAP) void load()
    }

    setLoading(true)
    setLoadError(null)
    void load()
    window.addEventListener('focus', refresh)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      cancelled = true
      latest.current = null
      setValues(new Map())
      window.removeEventListener('focus', refresh)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [userId, table, attempt])

  const edit = useCallback(
    (change: (current: ReadonlyMap<K, V>) => [K, E][]) => {
      if (!userId || !latest.current) return
      const changes = change(latest.current)
      sinceLoadBegan.current?.push(...changes)
      const next = withEdits(table, latest.current, changes)
      latest.current = next
      setValues(next)
      table.queueFor(userId).put(changes)
    },
    [userId, table],
  )

  const retryLoad = useCallback(() => setAttempt((n) => n + 1), [])

  return { values, edit, loading, loadError, retryLoad }
}
