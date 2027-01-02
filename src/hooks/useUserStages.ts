import { useCallback, useMemo } from 'react'
import { supabase } from '../lib/supabase'
import { saveQueues } from '../lib/saveQueue'
import { loadAll, replace, useSyncedMap, type SyncedTable } from './useSyncedMap'

export const stageTable: SyncedTable<string, number> = {
  label: 'stage progress',
  copyAs: 'stages',
  load: async () => {
    const res = await loadAll<{ stage_id: string; cleared: boolean; stars: number }>((from, to) =>
      supabase!
        .from('user_stage_progress')
        .select('stage_id, cleared, stars')
        .order('stage_id')
        .range(from, to),
    )
    if (res.error) return res
    return {
      data: new Map(res.data.filter((r) => r.cleared).map((r) => [r.stage_id, r.stars ?? 1])),
      error: null,
    }
  },
  sample: ({ stages }) => new Map(Object.entries(stages)),
  apply: replace,
  // 0 stars means no row, so a batch can hold both upserts and deletes.
  queueFor: saveQueues(async (userId, entries, signal) => {
    const set = entries.filter(([, stars]) => stars > 0)
    const unset = entries.filter(([, stars]) => stars <= 0).map(([id]) => id)
    if (set.length > 0) {
      const res = await supabase!
        .from('user_stage_progress')
        .upsert(
          set.map(([stage_id, stars]) => ({ user_id: userId, stage_id, cleared: true, stars })),
        )
        .abortSignal(signal)
      if (res.error) return res
    }
    if (unset.length > 0) {
      return supabase!
        .from('user_stage_progress')
        .delete()
        .eq('user_id', userId)
        .in('stage_id', unset)
        .abortSignal(signal)
    }
    return { error: null }
  }),
}

const clamp = (n: number) => Math.min(4, Math.max(0, n))

/**
 * Tracks how many crown stars each sub-chapter is cleared at (1–4 for Legend
 * chapters, 1 for everything else). A sub-chapter with 0 stars has no row.
 *
 * - `getStars(id)` → 0..4
 * - `setStars(id, stars)` → single change (0 deletes the row)
 * - `setMany(ids, stars)` → bulk change in one write (used by Mark all / Clear all)
 * - `cleared` → Set of stage_ids with ≥1 star, for the optimizer's resist-gating
 */
export function useUserStages() {
  const { values, edit, loading, loadError, retryLoad } = useSyncedMap(stageTable)

  const cleared = useMemo(
    () => new Set([...values].filter(([, stars]) => stars > 0).map(([id]) => id)),
    [values],
  )
  const getStars = useCallback((stageId: string) => values.get(stageId) ?? 0, [values])
  const isCleared = useCallback((stageId: string) => cleared.has(stageId), [cleared])

  const setStars = useCallback(
    (stageId: string, n: number) => edit(() => [[stageId, clamp(n)]]),
    [edit],
  )
  const setMany = useCallback(
    (stageIds: string[], n: number) => edit(() => stageIds.map((id) => [id, clamp(n)])),
    [edit],
  )

  return { cleared, getStars, isCleared, setStars, setMany, loading, loadError, retryLoad }
}
