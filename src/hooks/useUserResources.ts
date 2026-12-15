import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'

/**
 * Spendable roll currency (user_resources, one row per user). The roll planner
 * needs these to say "burn 12 singles here, then spend the Platinum Ticket" -
 * without a budget it can only rank pools, not schedule them.
 *
 * legend_tickets arrives in migration 0005; a database still on 0004 just
 * reports a missing column, which we surface rather than silently zeroing.
 */
export interface UserResources {
  cat_food: number
  rare_tickets: number
  platinum_tickets: number
  legend_tickets: number
}

export const EMPTY_RESOURCES: UserResources = {
  cat_food: 0,
  rare_tickets: 0,
  platinum_tickets: 0,
  legend_tickets: 0,
}

const COLUMNS = 'cat_food, rare_tickets, platinum_tickets, legend_tickets'

/** Columns that exist before migration 0005. */
const LEGACY_COLUMNS = 'cat_food, rare_tickets, platinum_tickets'

export const MIGRATION_HINT =
  'Legend Ticket counts need migration 0005. Run supabase/migrations/0005_legend_tickets.sql in the Supabase SQL editor. Everything else still works.'

/** Postgres 42703 = undefined_column. */
const isMissingLegendColumn = (err: { code?: string; message: string }): boolean =>
  err.code === '42703' || err.message.includes('legend_tickets')

/**
 * Loads the single resources row, applies edits optimistically, and upserts on
 * a short debounce so holding a stepper doesn't fire a write per tick, the
 * same shape as useUserCats, minus the per-key fan-out (there's only one row).
 *
 * A database still on 0004 has no legend_tickets column, and PostgREST fails
 * the *whole* select over it, which would take cat food and the other two
 * tickets down with it. So we retry without that column and carry on in a
 * degraded mode instead, since the plan is still useful without Legend Tickets.
 */
export function useUserResources() {
  const { session } = useAuth()
  const [resources, setResources] = useState<UserResources>(EMPTY_RESOURCES)
  const [loading, setLoading] = useState(true)
  const [syncError, setSyncError] = useState<string | null>(null)
  /** False when the database predates migration 0005. */
  const [hasLegendTickets, setHasLegendTickets] = useState(true)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const latest = useRef(resources)
  latest.current = resources
  const legendReady = useRef(true)
  legendReady.current = hasLegendTickets

  useEffect(() => {
    if (!supabase || !session) return
    let cancelled = false

    const apply = (row: Partial<UserResources> | null) => {
      if (row) setResources({ ...EMPTY_RESOURCES, ...row })
      setLoading(false)
    }

    void (async () => {
      if (!supabase) return
      const full = await supabase.from('user_resources').select(COLUMNS).maybeSingle()
      if (cancelled) return

      if (!full.error) {
        apply(full.data as Partial<UserResources> | null)
        return
      }
      if (!isMissingLegendColumn(full.error)) {
        setSyncError(`Failed to load resources: ${full.error.message}`)
        setLoading(false)
        return
      }

      setHasLegendTickets(false)
      setSyncError(MIGRATION_HINT)
      const legacy = await supabase.from('user_resources').select(LEGACY_COLUMNS).maybeSingle()
      if (cancelled) return
      if (legacy.error) setSyncError(`Failed to load resources: ${legacy.error.message}`)
      else apply(legacy.data as Partial<UserResources> | null)
    })()

    return () => {
      cancelled = true
    }
  }, [session])

  const update = useCallback(
    (patch: Partial<UserResources>) => {
      if (!supabase || !session) return
      setResources((prev) => ({ ...prev, ...patch }))
      if (timer.current) clearTimeout(timer.current)
      timer.current = setTimeout(() => {
        timer.current = null
        if (!supabase) return
        // Writing a column the database doesn't have fails the whole upsert.
        const { legend_tickets, ...legacy } = latest.current
        const row = legendReady.current ? { ...legacy, legend_tickets } : legacy
        void supabase
          .from('user_resources')
          .upsert({ user_id: session.user.id, ...row })
          .then(({ error }) => {
            if (error) setSyncError(`Save failed: ${error.message}`)
            else setSyncError(legendReady.current ? null : MIGRATION_HINT)
          })
      }, 500)
    },
    [session],
  )

  return { resources, loading, update, syncError, hasLegendTickets }
}
