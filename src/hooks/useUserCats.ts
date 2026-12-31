import { useCallback } from 'react'
import { supabase } from '../lib/supabase'
import { saveQueues } from '../lib/saveQueue'
import { loadAll, useSyncedMap, type SyncedTable } from './useSyncedMap'

export interface UserCat {
  cat_id: number
  owned: boolean
  form: number
  level: number
  plus_level: number
}

export type UserCatPatch = Partial<Omit<UserCat, 'cat_id'>>

const defaultRow = (catId: number): UserCat => ({
  cat_id: catId,
  owned: false,
  form: 0,
  level: 1,
  plus_level: 0,
})

const table: SyncedTable<number, UserCat> = {
  label: 'collection',
  load: async () => {
    const res = await loadAll<UserCat>((from, to) =>
      supabase!
        .from('user_cats')
        .select('cat_id, owned, form, level, plus_level')
        .order('cat_id')
        .range(from, to),
    )
    return res.error ? res : { data: new Map(res.data.map((r) => [r.cat_id, r])), error: null }
  },
  queueFor: saveQueues((userId, entries, signal) =>
    supabase!
      .from('user_cats')
      .upsert(entries.map(([, row]) => ({ user_id: userId, ...row })))
      .abortSignal(signal),
  ),
}

/**
 * This user's collection rows. RLS scopes every query to the signed-in user;
 * user_id is sent explicitly to satisfy the insert WITH CHECK.
 */
export function useUserCats() {
  const { values: rows, edit, loading, loadError, retryLoad } = useSyncedMap(table)

  const update = useCallback(
    (catId: number, patch: UserCatPatch) =>
      edit((cur) => [[catId, { ...(cur.get(catId) ?? defaultRow(catId)), ...patch }]]),
    [edit],
  )

  /** Bulk-set the owned flag. Preserves each cat's existing form/level. */
  const markManyOwned = useCallback(
    (catIds: number[], owned = true) =>
      edit((cur) => catIds.map((id) => [id, { ...(cur.get(id) ?? defaultRow(id)), owned }])),
    [edit],
  )

  return { rows, loading, update, markManyOwned, loadError, retryLoad }
}
