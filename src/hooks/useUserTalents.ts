import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'

export interface UserTalent {
  cat_id: number
  talent_id: number
  level: number
}

const key = (catId: number, talentId: number) => `${catId}:${talentId}`

/**
 * Loads all of this user's talent levels once, keyed "catId:talentId", then
 * applies edits optimistically and upserts each changed talent with a short
 * debounce. Mirrors useUserCats. RLS scopes every row to the signed-in user;
 * user_id is sent explicitly to satisfy the insert WITH CHECK.
 */
export function useUserTalents() {
  const { session } = useAuth()
  const [levels, setLevels] = useState<Map<string, number>>(new Map())
  const [loading, setLoading] = useState(true)
  const [syncError, setSyncError] = useState<string | null>(null)
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>())
  const latest = useRef(levels)
  latest.current = levels

  useEffect(() => {
    if (!supabase || !session) return
    let cancelled = false
    supabase
      .from('user_talents')
      .select('cat_id, talent_id, level')
      .then(({ data, error }) => {
        if (cancelled) return
        if (error) setSyncError(`Failed to load talents: ${error.message}`)
        else setLevels(new Map((data as UserTalent[]).map((r) => [key(r.cat_id, r.talent_id), r.level])))
        setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [session])

  const getLevel = useCallback(
    (catId: number, talentId: number) => levels.get(key(catId, talentId)) ?? 0,
    [levels],
  )

  const setLevel = useCallback(
    (catId: number, talentId: number, level: number) => {
      if (!supabase || !session) return
      const k = key(catId, talentId)
      setLevels((prev) => new Map(prev).set(k, level))
      const pending = timers.current.get(k)
      if (pending) clearTimeout(pending)
      timers.current.set(
        k,
        setTimeout(() => {
          timers.current.delete(k)
          const lvl = latest.current.get(k) ?? 0
          if (!supabase) return
          void supabase
            .from('user_talents')
            .upsert({ user_id: session.user.id, cat_id: catId, talent_id: talentId, level: lvl })
            .then(({ error }) => setSyncError(error ? `Save failed: ${error.message}` : null))
        }, 400),
      )
    },
    [session],
  )

  return { getLevel, setLevel, loading, syncError }
}
