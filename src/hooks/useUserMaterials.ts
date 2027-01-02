import { useCallback } from 'react'
import { supabase } from '../lib/supabase'
import { saveQueues } from '../lib/saveQueue'
import { loadAll, replace, useSyncedMap, type SyncedTable } from './useSyncedMap'

export const materialTable: SyncedTable<string, number> = {
  label: 'materials',
  copyAs: 'materials',
  load: async () => {
    const res = await loadAll<{ material_id: string; quantity: number }>((from, to) =>
      supabase!
        .from('user_materials')
        .select('material_id, quantity')
        .order('material_id')
        .range(from, to),
    )
    return res.error
      ? res
      : { data: new Map(res.data.map((r) => [r.material_id, r.quantity])), error: null }
  },
  sample: ({ materials }) => new Map(Object.entries(materials)),
  apply: replace,
  queueFor: saveQueues((userId, entries, signal) =>
    supabase!
      .from('user_materials')
      .upsert(
        entries.map(([material_id, quantity]) => ({ user_id: userId, material_id, quantity })),
      )
      .abortSignal(signal),
  ),
}

/** This user's material quantities, keyed by material_id. */
export function useUserMaterials() {
  const { values, edit, loading, loadError, retryLoad } = useSyncedMap(materialTable)

  const getQuantity = useCallback((id: string) => values.get(id) ?? 0, [values])
  const setQuantity = useCallback(
    (id: string, quantity: number) => edit(() => [[id, Math.max(0, quantity)]]),
    [edit],
  )

  return { getQuantity, setQuantity, loading, loadError, retryLoad }
}
