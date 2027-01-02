import { useCallback, useMemo } from 'react'
import { supabase } from '../lib/supabase'
import { mergePatch, saveQueues } from '../lib/saveQueue'
import { useSyncedMap, type SyncedTable } from './useSyncedMap'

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

/** A database still on 0004 gives, and accepts, a row without legend_tickets. */
type StoredResources = Omit<UserResources, 'legend_tickets'> & { legend_tickets?: number }

/** There is only one row, so it is a map with one key. */
const ROW = 'row'

/**
 * A database still on 0004 has no legend_tickets column, and PostgREST fails
 * the *whole* select over it, which would take cat food and the other two
 * tickets down with it. So we retry without that column and carry on in a
 * degraded mode instead, since the plan is still useful without Legend Tickets.
 */
export const resourceTable: SyncedTable<typeof ROW, StoredResources, Partial<StoredResources>> = {
  label: 'resources',
  load: async () => {
    const full = await supabase!.from('user_resources').select(COLUMNS).maybeSingle()
    if (!full.error) {
      return { data: new Map([[ROW, { ...EMPTY_RESOURCES, ...full.data }]]), error: null }
    }
    if (!isMissingLegendColumn(full.error)) return { data: null, error: full.error }

    const legacy = await supabase!.from('user_resources').select(LEGACY_COLUMNS).maybeSingle()
    if (legacy.error) return { data: null, error: legacy.error }
    const { legend_tickets: _, ...empty } = EMPTY_RESOURCES
    return { data: new Map([[ROW, { ...empty, ...legacy.data }]]), error: null }
  },
  sample: ({ resources }) => new Map([[ROW, resources]]),
  apply: (row, patch) => ({ ...row!, ...patch }),
  // Only the edited counts are sent, so the others keep what another device set.
  queueFor: saveQueues(
    (userId, entries, signal) =>
      supabase!
        .from('user_resources')
        .upsert(entries.map(([, patch]) => ({ user_id: userId, ...patch })))
        .abortSignal(signal),
    mergePatch,
  ),
}

/** This user's spendable roll currency. */
export function useUserResources() {
  const { values, edit, loading, loadError, retryLoad } = useSyncedMap(resourceTable)
  const stored = values.get(ROW)
  /** False when the database predates migration 0005. */
  const hasLegendTickets = !stored || stored.legend_tickets !== undefined
  const resources = useMemo<UserResources>(() => ({ ...EMPTY_RESOURCES, ...stored }), [stored])

  const update = useCallback(
    (patch: Partial<UserResources>) => edit(() => [[ROW, patch]]),
    [edit],
  )

  return { resources, loading, update, loadError, retryLoad, hasLegendTickets }
}
