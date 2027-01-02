import { useCallback } from 'react'
import { useAuth } from '../lib/auth'
import { isMissingTable } from '../lib/missing'
import { mergePatch, saveQueues } from '../lib/saveQueue'
import { newCode, SAMPLE_CODE } from '../lib/sharing'
import { supabase } from '../lib/supabase'
import { useSyncedMap, type SyncedTable } from './useSyncedMap'

interface Share {
  /** The secret part of the link, null while sharing is off. */
  code: string | null
  /** Shown on the shared page. Empty unless the player typed one. */
  name: string
}

/** There is only one row, so it is a map with one key. */
const ROW = 'row'
const OFF: Share = { code: null, name: '' }

/** `null` stands for a database without migration 0007: nothing can be shared yet. */
const table: SyncedTable<typeof ROW, Share | null, Partial<Share>> = {
  label: 'your sharing setting',
  load: async () => {
    const { data, error } = await supabase!.from('user_shares').select('code, name').maybeSingle()
    if (error) {
      return isMissingTable(error) ? { data: new Map([[ROW, null]]), error: null } : { data: null, error }
    }
    return { data: new Map(data ? [[ROW, data as Share]] : []), error: null }
  },
  sample: () => new Map([[ROW, OFF]]),
  apply: (share, patch) => ({ ...(share ?? OFF), ...patch }),
  queueFor: saveQueues(
    (userId, entries, signal) =>
      supabase!
        .from('user_shares')
        .upsert(entries.map(([, patch]) => ({ user_id: userId, ...patch })))
        .abortSignal(signal),
    mergePatch,
  ),
}

/** Whether this player shares their collection, and under which link. */
export function useUserShare() {
  const { values, edit, loading, loadError, retryLoad } = useSyncedMap(table)
  const { demo } = useAuth()
  const stored = values.get(ROW)
  const available = stored !== null
  const { code, name } = stored ?? OFF

  const change = useCallback(
    (patch: Partial<Share>) => edit((rows) => (rows.get(ROW) === null ? [] : [[ROW, patch]])),
    [edit],
  )
  /** Always a new link, so one that was turned off never comes back. */
  const turnOn = useCallback(() => change({ code: demo ? SAMPLE_CODE : newCode() }), [change, demo])
  const turnOff = useCallback(() => change({ code: null }), [change])
  const setName = useCallback((next: string) => change({ name: next }), [change])

  return { code, name, available, turnOn, turnOff, setName, loading, loadError, retryLoad }
}
