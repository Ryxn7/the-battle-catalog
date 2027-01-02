import { useCallback, useEffect } from 'react'
import { supabase } from '../lib/supabase'
import { saveQueues } from '../lib/saveQueue'
import {
  afterRoll,
  beforeRoll,
  deviceState,
  NO_POSITION,
  readSeed,
  setDeviceState,
  useDeviceState,
  type SeedPosition,
} from '../lib/seedState'
import type { TrackCat } from '../lib/seedTracker'
import { useAuth } from '../lib/auth'
import { replace, useSyncedMap, type SyncedTable } from './useSyncedMap'

/** There is only one row, so it is a map with one key. */
const ROW = 'row'

/** PostgREST's and Postgres's codes for a table that does not exist. */
const isMissingTable = (error: { code?: string }) =>
  error.code === 'PGRST205' || error.code === '42P01'

/**
 * Saved whole, never column by column: a seed with another roll's history
 * would be wrong. `null` stands for a database without migration 0006, where
 * the position stays in the browser as it used to.
 *
 * No `copyAs`: rolls made from an old seed would show the wrong cats.
 */
const table: SyncedTable<typeof ROW, SeedPosition | null> = {
  label: 'your seed',
  load: async () => {
    const { data, error } = await supabase!
      .from('user_seed_state')
      .select('seed, last_id, history')
      .maybeSingle()
    if (error) {
      return isMissingTable(error) ? { data: new Map([[ROW, null]]), error: null } : { data: null, error }
    }
    if (!data) return { data: new Map(), error: null }
    const position: SeedPosition = {
      seedInput: data.seed === null ? '' : String(data.seed),
      lastId: data.last_id,
      history: data.history,
    }
    return { data: new Map([[ROW, position]]), error: null }
  },
  sample: ({ seed }) => new Map([[ROW, seed]]),
  apply: replace,
  queueFor: saveQueues((userId, entries, signal) =>
    supabase!
      .from('user_seed_state')
      .upsert(
        entries.flatMap(([, at]) =>
          at
            ? [{
                user_id: userId,
                seed: at.seedInput === '' ? null : Number(at.seedInput),
                last_id: at.lastId,
                history: at.history,
              }]
            : [],
        ),
      )
      .abortSignal(signal),
  ),
}

/**
 * The seed session. The Seed Tracker and the Roll Plan both read it, so they
 * agree on where the shared stream sits, and it follows the account from one
 * device to the next.
 */
export function useSeedSession() {
  const { values, edit, loading, loadError, retryLoad } = useSyncedMap(table)
  const { demo } = useAuth()
  const device = useDeviceState()
  const stored = values.get(ROW)
  const ready = !loading && !loadError
  const deviceOnly = stored === null
  const position = (deviceOnly ? device : stored) ?? NO_POSITION

  const change = useCallback(
    (next: (at: SeedPosition) => SeedPosition) => {
      if (deviceOnly) setDeviceState(next(deviceState()))
      else edit((rows) => [[ROW, next(rows.get(ROW) ?? NO_POSITION)]])
    },
    [deviceOnly, edit],
  )

  /** Moves the position kept in this browser to the account. */
  const keepDeviceSeed = useCallback(() => {
    const { seedInput, lastId, history } = deviceState()
    if (!seedInput) return
    change(() => ({ seedInput, lastId, history }))
    setDeviceState(NO_POSITION)
  }, [change])
  const dropDeviceSeed = useCallback(() => setDeviceState(NO_POSITION), [])

  // A browser used before seeds were synced still has its own. Move it over
  // when the account has none. When it has another, only the player knows which
  // one is current. The demo must leave it alone: it belongs to a real player.
  const kept = !demo && ready && !deviceOnly && device.seedInput !== ''
  const redundant =
    kept && stored?.seedInput === device.seedInput && stored.lastId === device.lastId
  const movable = kept && !stored?.seedInput
  useEffect(() => {
    if (movable) keepDeviceSeed()
    else if (redundant) dropDeviceSeed()
  }, [movable, redundant, keepDeviceSeed, dropDeviceSeed])

  const setSeedInput = useCallback(
    (value: string, knownEventKey?: (key: string) => boolean) => {
      const { position: entered, eventKey } = readSeed(value)
      change(() => entered)
      if (eventKey && (!knownEventKey || knownEventKey(eventKey))) setDeviceState({ eventKey })
    },
    [change],
  )
  const rollTo = useCallback(
    (cat: TrackCat, name: string) => change((at) => afterRoll(at, cat, name)),
    [change],
  )
  const undoRoll = useCallback(() => change((at) => beforeRoll(at, at.history.length - 1)), [change])
  const resetRolls = useCallback(() => change((at) => beforeRoll(at, 0)), [change])

  return {
    seedInput: position.seedInput,
    lastId: position.lastId,
    history: position.history,
    eventKey: device.eventKey,
    count: device.count,
    forceGuaranteed: device.forceGuaranteed,
    /** Another seed this browser kept from before syncing, for the player to choose. */
    deviceSeed: kept && !movable && !redundant ? device : null,
    keepDeviceSeed,
    dropDeviceSeed,
    setSeedInput,
    rollTo,
    undoRoll,
    resetRolls,
    loading,
    loadError,
    retryLoad,
  }
}
