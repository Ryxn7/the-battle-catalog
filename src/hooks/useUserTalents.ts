import { useCallback } from 'react'
import { supabase } from '../lib/supabase'
import { saveQueues } from '../lib/saveQueue'
import { loadAll, replace, useSyncedMap, type SyncedTable } from './useSyncedMap'

export interface UserTalent {
  cat_id: number
  talent_id: number
  level: number
}

const key = (catId: number, talentId: number) => `${catId}:${talentId}`

export const talentTable: SyncedTable<string, UserTalent> = {
  label: 'talents',
  copyAs: 'talents',
  load: async () => {
    // The game has more talents than fit in one page of results.
    const res = await loadAll<UserTalent>((from, to) =>
      supabase!
        .from('user_talents')
        .select('cat_id, talent_id, level')
        .order('cat_id')
        .order('talent_id')
        .range(from, to),
    )
    return res.error
      ? res
      : { data: new Map(res.data.map((r) => [key(r.cat_id, r.talent_id), r])), error: null }
  },
  sample: ({ talents }) =>
    new Map(
      talents.map(([cat_id, talent_id, level]) => [
        key(cat_id, talent_id),
        { cat_id, talent_id, level },
      ]),
    ),
  apply: replace,
  queueFor: saveQueues((userId, entries, signal) =>
    supabase!
      .from('user_talents')
      .upsert(entries.map(([, row]) => ({ user_id: userId, ...row })))
      .abortSignal(signal),
  ),
}

/** This user's talent levels. */
export function useUserTalents() {
  const { values, edit, loading, loadError, retryLoad } = useSyncedMap(talentTable)

  const getLevel = useCallback(
    (catId: number, talentId: number) => values.get(key(catId, talentId))?.level ?? 0,
    [values],
  )
  const setLevel = useCallback(
    (catId: number, talentId: number, level: number) =>
      edit(() => [[key(catId, talentId), { cat_id: catId, talent_id: talentId, level }]]),
    [edit],
  )

  return { getLevel, setLevel, loading, loadError, retryLoad }
}
