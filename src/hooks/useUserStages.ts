import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'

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
  const { session } = useAuth()
  const [stars, setStars] = useState<Map<string, number>>(new Map())
  const [loading, setLoading] = useState(true)
  const [syncError, setSyncError] = useState<string | null>(null)
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>())
  const latest = useRef(stars)
  latest.current = stars

  useEffect(() => {
    if (!supabase || !session) return
    let cancelled = false
    supabase
      .from('user_stage_progress')
      .select('stage_id, cleared, stars')
      .then(({ data, error }) => {
        if (cancelled) return
        if (error) setSyncError(`Failed to load stage progress: ${error.message}`)
        else
          setStars(
            new Map(
              (data as { stage_id: string; cleared: boolean; stars: number }[])
                .filter((r) => r.cleared)
                .map((r) => [r.stage_id, r.stars ?? 1]),
            ),
          )
        setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [session])

  const cleared = useMemo(() => new Set(stars.keys()), [stars])
  const getStars = useCallback((stageId: string) => stars.get(stageId) ?? 0, [stars])
  const isCleared = useCallback((stageId: string) => stars.has(stageId), [stars])

  const flushOne = useCallback(
    (stageId: string) => {
      if (!supabase || !session) return
      const n = latest.current.get(stageId) ?? 0
      const op =
        n > 0
          ? supabase.from('user_stage_progress').upsert({ user_id: session.user.id, stage_id: stageId, cleared: true, stars: n })
          : supabase.from('user_stage_progress').delete().eq('stage_id', stageId)
      void op.then(({ error }) => setSyncError(error ? `Save failed: ${error.message}` : null))
    },
    [session],
  )

  const setStarsFor = useCallback(
    (stageId: string, n: number) => {
      if (!supabase || !session) return
      const next = new Map(latest.current)
      if (n <= 0) next.delete(stageId)
      else next.set(stageId, Math.min(4, n))
      latest.current = next
      setStars(next)

      const pending = timers.current.get(stageId)
      if (pending) clearTimeout(pending)
      timers.current.set(
        stageId,
        setTimeout(() => {
          timers.current.delete(stageId)
          flushOne(stageId)
        }, 300),
      )
    },
    [session, flushOne],
  )

  // Bulk update (e.g. Mark all / Clear all), one optimistic state change and a
  // single upsert/delete, so it can't clobber itself the way many toggle() calls would.
  const setMany = useCallback(
    (stageIds: string[], n: number) => {
      if (!supabase || !session || stageIds.length === 0) return
      const next = new Map(latest.current)
      for (const id of stageIds) {
        if (n <= 0) next.delete(id)
        else next.set(id, Math.min(4, n))
      }
      latest.current = next
      setStars(next)

      const op =
        n > 0
          ? supabase
              .from('user_stage_progress')
              .upsert(stageIds.map((stage_id) => ({ user_id: session.user.id, stage_id, cleared: true, stars: n })))
          : supabase.from('user_stage_progress').delete().in('stage_id', stageIds)
      void op.then(({ error }) => setSyncError(error ? `Save failed: ${error.message}` : null))
    },
    [session],
  )

  return { cleared, getStars, isCleared, setStars: setStarsFor, setMany, loading, syncError }
}
