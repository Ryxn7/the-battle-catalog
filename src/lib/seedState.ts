/**
 * The seed session: which seed you're on, what you rolled last, and the rolls
 * you've clicked through to get here. The rules are here; useSeedSession keeps
 * the result with the account.
 *
 * Rolling really moves the seed. Clicking a cat on godfat navigates to
 * `?seed=<slot_seed>&last=<id>` (route.rb#uri_to_roll), the seed you carry is
 * the slot seed that roll consumed, and `last` is needed so the rare-dupe rule
 * still sees your previous cat. `seedAfter` in seedTracker.ts is that rule;
 * here we just keep the history so it's undoable, since we have no URL bar to
 * go back through.
 */
import { useSyncExternalStore } from 'react'
import { catNumber, seedAfter, type TrackCat } from './seedTracker'

const KEY = 'seed-tracker-state-v2'
/** Pre-history sessions stored only seed/event/count. */
const LEGACY_KEY = 'seed-tracker-state-v1'

export interface RollHistoryEntry {
  /** The seed you were on *before* this roll, so undo can restore it. */
  seed: string
  lastId: number
  /** godfat position label of the cell you rolled, e.g. "13A" / "1AG". */
  from: string
  name: string
}

/** Where you are in the shared stream. Follows the account. */
export interface SeedPosition {
  seedInput: string
  /** godfat id of the cat rolled last; 0 when unknown. */
  lastId: number
  /** Rolls clicked through, oldest first. */
  history: RollHistoryEntry[]
}

/** How this device shows the stream. Stays in the browser. */
export interface SeedView {
  eventKey: string
  count: number
  /**
   * godfat's `force_guaranteed`: simulate a guaranteed set of this many rolls
   * even on a banner that doesn't run one. 0 = off (use the real banner).
   * Shared with /plan, because "should I wait for the guaranteed counterpart?"
   * is a question about the itinerary, not just the table.
   */
  forceGuaranteed: number
}

export const NO_POSITION: SeedPosition = { seedInput: '', lastId: 0, history: [] }

/* ── Moving through the stream ───────────────────────────────────────────── */

/** Seeds are 32-bit, so a longer number is a typo and not another way to write one. */
const MAX_SEED = 0xffffffff
export const isTooBig = (seedInput: string): boolean => Number(seedInput) > MAX_SEED

/** The seed as a number, or null while the input is empty/invalid. */
export function parseSeed(seedInput: string): number | null {
  const n = Number(seedInput)
  return n > 0 && n <= MAX_SEED ? n : null
}

/** Longer is never a seed, and would not survive being stored as a number. */
const MAX_DIGITS = 15

/**
 * A typed or pasted seed: a raw number or a whole godfat URL, picking up
 * `event` and `last` when they're there. It starts a fresh session, the old
 * history belonged to a different stream.
 */
export function readSeed(value: string): { position: SeedPosition; eventKey: string | null } {
  const inUrl = value.match(/seed=(\d+)/)
  return {
    position: {
      seedInput: (inUrl ? inUrl[1] : value.replace(/[^\d]/g, '')).slice(0, MAX_DIGITS),
      lastId: (inUrl && Number(value.match(/last=(\d+)/)?.[1])) || 0,
      history: [],
    },
    eventKey: (inUrl && value.match(/event=([0-9_-]+)/)?.[1]) || null,
  }
}

/**
 * Roll the cell you clicked: the seed moves to that roll's slot seed and the
 * cat becomes your `last`. The tracker then re-anchors, so row 1 is your *next*
 * roll, which is the whole point, and why this isn't the same thing as the
 * highlight-only path trace.
 */
export function afterRoll(at: SeedPosition, cat: TrackCat, name: string): SeedPosition {
  const after = seedAfter(cat)
  return {
    seedInput: String(after.seed),
    lastId: after.lastId,
    history: [
      ...at.history,
      { seed: at.seedInput, lastId: at.lastId, from: catNumber(cat), name },
    ],
  }
}

/** Back to just before the history's roll number `index`. */
export function beforeRoll(at: SeedPosition, index: number): SeedPosition {
  const roll = at.history[index]
  if (!roll) return at
  return { seedInput: roll.seed, lastId: roll.lastId, history: at.history.slice(0, index) }
}

/* ── What this browser keeps ─────────────────────────────────────────────── */

/**
 * The position is only here from before it was synced, or while the database
 * has no table for it (migration 0006).
 */
type DeviceState = SeedView & SeedPosition

const BLANK: DeviceState = { ...NO_POSITION, eventKey: '', count: 100, forceGuaranteed: 0 }

function load(): DeviceState {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) {
      const kept = { ...BLANK, ...(JSON.parse(raw) as Partial<DeviceState>) }
      return { ...kept, seedInput: kept.seedInput.slice(0, MAX_DIGITS) }
    }
    const legacy = localStorage.getItem(LEGACY_KEY)
    if (legacy) {
      const old = JSON.parse(legacy) as Partial<DeviceState>
      return {
        ...BLANK,
        seedInput: String(old.seedInput ?? '').slice(0, MAX_DIGITS),
        eventKey: String(old.eventKey ?? ''),
        count: Number(old.count ?? BLANK.count),
      }
    }
  } catch {
    /* corrupt or unavailable storage, start fresh rather than fail the page */
  }
  return BLANK
}

let state: DeviceState = load()
const listeners = new Set<() => void>()

const subscribe = (listener: () => void): (() => void) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export const deviceState = (): DeviceState => state

export function setDeviceState(change: Partial<DeviceState>): void {
  state = { ...state, ...change }
  try {
    localStorage.setItem(KEY, JSON.stringify(state))
  } catch {
    /* quota or private mode, it just won't survive a reload */
  }
  for (const listener of listeners) listener()
}

export const useDeviceState = (): DeviceState =>
  useSyncExternalStore(subscribe, deviceState, deviceState)
