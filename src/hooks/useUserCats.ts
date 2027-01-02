import { useCallback } from 'react'
import { supabase } from '../lib/supabase'
import { groupByColumns, mergePatch, saveQueues } from '../lib/saveQueue'
import { loadAll, useSyncedMap, type SyncedTable } from './useSyncedMap'

export interface UserCat {
  cat_id: number
  owned: boolean
  form: number
  level: number
  plus_level: number
}

export type UserCatPatch = Partial<Omit<UserCat, 'cat_id'>>

export const defaultRow = (catId: number): UserCat => ({
  cat_id: catId,
  owned: false,
  form: 0,
  level: 1,
  plus_level: 0,
})

/**
 * Saves only the columns that were edited, so a device with an old copy of a cat
 * cannot undo what another device changed on it. Columns left out of a new row
 * get the database defaults, which match defaultRow except for `owned`.
 */
export const catTable: SyncedTable<number, UserCat, UserCatPatch> = {
  label: 'collection',
  copyAs: 'cats',
  // An account without cats is greeted as a new player.
  skipEmptyCopy: true,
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
  sample: ({ cats }) =>
    new Map(
      cats.map(([cat_id, form, level, plus_level]) => [
        cat_id,
        { cat_id, owned: true, form, level, plus_level },
      ]),
    ),
  apply: (row, patch, catId) => ({ ...(row ?? defaultRow(catId)), ...patch }),
  queueFor: saveQueues(async (userId, entries, signal) => {
    const rows = entries.map(([cat_id, patch]) => ({ user_id: userId, cat_id, ...patch }))
    for (const group of groupByColumns(rows)) {
      const res = await supabase!.from('user_cats').upsert(group).abortSignal(signal)
      if (res.error) return res
    }
    return { error: null }
  }, mergePatch),
}

/**
 * This user's collection rows. RLS scopes every query to the signed-in user;
 * user_id is sent explicitly to satisfy the insert WITH CHECK.
 */
export function useUserCats() {
  const { values: rows, edit, loading, loadError, retryLoad } = useSyncedMap(catTable)

  const update = useCallback(
    (catId: number, patch: UserCatPatch) =>
      edit((cur) => [[catId, cur.has(catId) ? patch : { owned: false, ...patch }]]),
    [edit],
  )

  /** Bulk-set the owned flag. Preserves each cat's existing form/level. */
  const markManyOwned = useCallback(
    (catIds: number[], owned = true) =>
      edit(() => catIds.map((id) => [id, { owned }])),
    [edit],
  )

  return { rows, loading, update, markManyOwned, loadError, retryLoad }
}
