import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'

/**
 * Loads this user's material quantities once (keyed by material_id), then
 * applies edits optimistically and upserts each changed material with a short
 * debounce. Mirrors useUserCats/useUserTalents; RLS scopes rows to the user.
 */
export function useUserMaterials() {
  const { session } = useAuth()
  const [quantities, setQuantities] = useState<Map<string, number>>(new Map())
  const [loading, setLoading] = useState(true)
  const [syncError, setSyncError] = useState<string | null>(null)
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>())
  const latest = useRef(quantities)
  latest.current = quantities

  useEffect(() => {
    if (!supabase || !session) return
    let cancelled = false
    supabase
      .from('user_materials')
      .select('material_id, quantity')
      .then(({ data, error }) => {
        if (cancelled) return
        if (error) setSyncError(`Failed to load materials: ${error.message}`)
        else
          setQuantities(
            new Map((data as { material_id: string; quantity: number }[]).map((r) => [r.material_id, r.quantity])),
          )
        setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [session])

  const getQuantity = useCallback((id: string) => quantities.get(id) ?? 0, [quantities])

  const setQuantity = useCallback(
    (id: string, quantity: number) => {
      if (!supabase || !session) return
      const q = Math.max(0, quantity)
      setQuantities((prev) => new Map(prev).set(id, q))
      const pending = timers.current.get(id)
      if (pending) clearTimeout(pending)
      timers.current.set(
        id,
        setTimeout(() => {
          timers.current.delete(id)
          const val = latest.current.get(id) ?? 0
          if (!supabase) return
          void supabase
            .from('user_materials')
            .upsert({ user_id: session.user.id, material_id: id, quantity: val })
            .then(({ error }) => setSyncError(error ? `Save failed: ${error.message}` : null))
        }, 400),
      )
    },
    [session],
  )

  return { getQuantity, setQuantity, loading, syncError }
}
