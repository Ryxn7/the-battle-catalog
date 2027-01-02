import { useCallback, useEffect, useMemo, useSyncExternalStore } from 'react'
import { useAuth } from '../lib/auth'
import { DEMO_USER } from '../lib/demo'
import { storeFor, type SyncedTable, type TableState } from '../lib/tableStore'

export type { SyncedTable }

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

const NOT_LOADED: TableState<any, any> = { values: new Map(), loading: true, loadError: null }
const noSubscription = () => () => {}

/**
 * This user's rows of one table: edited optimistically and saved through the
 * table's queue. What an earlier page or visit loaded shows at once, and is read again
 * in the background on opening a page and on coming back to the browser tab,
 * since another device may have changed it.
 *
 * `table` must be a module-level constant.
 */
export function useSyncedMap<K, V, E>(table: SyncedTable<K, V, E>) {
  // The id, not the session: Supabase issues a new session object on every
  // token refresh, which is no reason to load anything again.
  const { session, demo } = useAuth()
  const userId = session?.user.id ?? (demo ? DEMO_USER : undefined)
  const store = useMemo(() => (userId ? storeFor(table, userId) : null), [table, userId])
  const state = useSyncExternalStore<TableState<K, V>>(
    store?.subscribe ?? noSubscription,
    store?.getState ?? (() => NOT_LOADED),
  )

  useEffect(() => {
    if (!store) return
    store.open()
    window.addEventListener('focus', store.refresh)
    document.addEventListener('visibilitychange', store.refresh)
    return () => {
      window.removeEventListener('focus', store.refresh)
      document.removeEventListener('visibilitychange', store.refresh)
    }
  }, [store])

  const edit = useCallback(
    (change: (current: ReadonlyMap<K, V>) => [K, E][]) => store?.edit(change),
    [store],
  )
  const retryLoad = useCallback(() => store?.open(), [store])

  return { ...state, edit, retryLoad }
}
