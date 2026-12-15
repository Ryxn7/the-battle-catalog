import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'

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

/**
 * Loads this user's collection rows once, then applies edits optimistically
 * and syncs each cat's row with a short debounce (so level-typing doesn't
 * fire an upsert per keystroke). RLS scopes every query to the signed-in
 * user; user_id is sent explicitly to satisfy the insert WITH CHECK.
 */
export function useUserCats() {
  const { session } = useAuth()
  const [rows, setRows] = useState<Map<number, UserCat>>(new Map())
  const [loading, setLoading] = useState(true)
  const [syncError, setSyncError] = useState<string | null>(null)
  const timers = useRef(new Map<number, ReturnType<typeof setTimeout>>())
  const latest = useRef(rows)
  latest.current = rows

  useEffect(() => {
    if (!supabase || !session) return
    let cancelled = false
    supabase
      .from('user_cats')
      .select('cat_id, owned, form, level, plus_level')
      .then(({ data, error }) => {
        if (cancelled) return
        if (error) {
          setSyncError(`Failed to load collection: ${error.message}`)
        } else {
          setRows(new Map((data as UserCat[]).map((r) => [r.cat_id, r])))
        }
        setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [session])

  const update = useCallback(
    (catId: number, patch: UserCatPatch) => {
      if (!supabase || !session) return
      setRows((prev) => {
        const next = new Map(prev)
        next.set(catId, { ...(prev.get(catId) ?? defaultRow(catId)), ...patch })
        return next
      })
      const pending = timers.current.get(catId)
      if (pending) clearTimeout(pending)
      timers.current.set(
        catId,
        setTimeout(() => {
          timers.current.delete(catId)
          const row = latest.current.get(catId)
          if (!row || !supabase) return
          void supabase
            .from('user_cats')
            .upsert({ user_id: session.user.id, ...row })
            .then(({ error }) => {
              setSyncError(error ? `Save failed: ${error.message}` : null)
            })
        }, 400),
      )
    },
    [session],
  )

  /**
   * Bulk-set the owned flag for many cats in one optimistic update + a single
   * upsert, so "Select all owned" on a whole rarity doesn't fan out into
   * hundreds of debounced writes. Preserves each cat's existing form/level.
   */
  const markManyOwned = useCallback(
    (catIds: number[], owned = true) => {
      if (!supabase || !session || catIds.length === 0) return
      const current = latest.current
      const updated = catIds.map((id) => ({ ...(current.get(id) ?? defaultRow(id)), owned }))
      setRows((prev) => {
        const next = new Map(prev)
        for (const r of updated) next.set(r.cat_id, r)
        return next
      })
      void supabase
        .from('user_cats')
        .upsert(updated.map((r) => ({ user_id: session.user.id, ...r })))
        .then(({ error }) => {
          setSyncError(error ? `Save failed: ${error.message}` : null)
        })
    },
    [session],
  )

  return { rows, loading, update, markManyOwned, syncError }
}
