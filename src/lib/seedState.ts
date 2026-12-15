/**
 * The seed session: which seed you're on, what you rolled last, and the rolls
 * you've clicked through to get here.
 *
 * This is a tiny module-level store rather than component state because two
 * pages read the same session, the Seed Tracker table and the Roll Plan
 * itinerary must agree on where the shared stream currently sits, or the plan
 * would be advice for a position you've already rolled past.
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

export interface SeedSession {
  seedInput: string
  /** godfat id of the cat rolled last; 0 when unknown. */
  lastId: number
  eventKey: string
  count: number
  /**
   * godfat's `force_guaranteed`: simulate a guaranteed set of this many rolls
   * even on a banner that doesn't run one. 0 = off (use the real banner).
   * Shared with /plan, because "should I wait for the guaranteed counterpart?"
   * is a question about the itinerary, not just the table.
   */
  forceGuaranteed: number
  /** Rolls clicked through this session, oldest first. */
  history: RollHistoryEntry[]
  /** The seed originally entered, so Reset can return to it. */
  origin: { seed: string; lastId: number } | null
}

const BLANK: SeedSession = {
  seedInput: '',
  lastId: 0,
  eventKey: '',
  count: 100,
  forceGuaranteed: 0,
  history: [],
  origin: null,
}

function load(): SeedSession {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) return { ...BLANK, ...(JSON.parse(raw) as Partial<SeedSession>) }
    const legacy = localStorage.getItem(LEGACY_KEY)
    if (legacy) {
      const old = JSON.parse(legacy) as Partial<SeedSession>
      return {
        ...BLANK,
        seedInput: String(old.seedInput ?? ''),
        eventKey: String(old.eventKey ?? ''),
        count: Number(old.count ?? BLANK.count),
      }
    }
  } catch {
    /* corrupt or unavailable storage, start fresh rather than fail the page */
  }
  return BLANK
}

let state: SeedSession = load()
const listeners = new Set<() => void>()

function commit(next: SeedSession): void {
  state = next
  try {
    localStorage.setItem(KEY, JSON.stringify(state))
  } catch {
    /* quota or private mode, the session just won't survive a reload */
  }
  for (const listener of listeners) listener()
}

const subscribe = (listener: () => void): (() => void) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

const snapshot = (): SeedSession => state

/** Subscribe a component to the seed session. */
export function useSeedSession(): SeedSession {
  return useSyncExternalStore(subscribe, snapshot, snapshot)
}

/** The seed as a number, or null while the input is empty/invalid. */
export function parseSeed(seedInput: string): number | null {
  const n = Number(seedInput)
  return Number.isFinite(n) && n > 0 ? n >>> 0 : null
}

export const setEventKey = (eventKey: string): void => commit({ ...state, eventKey })
export const setCount = (count: number): void => commit({ ...state, count })
/** Simulate an N-roll guaranteed set on banners that don't run one (0 = off). */
export const setForceGuaranteed = (forceGuaranteed: number): void =>
  commit({ ...state, forceGuaranteed })

/**
 * Type (or paste) a seed. Accepts a raw number or a whole godfat URL, picking
 * up `event` and `last` when they're there. A hand-entered seed starts a fresh
 * session, the old history belonged to a different stream.
 */
export function setSeedInput(value: string, knownEventKey?: (key: string) => boolean): void {
  const seedMatch = value.match(/seed=(\d+)/)
  if (!seedMatch) {
    commit({ ...state, seedInput: value.replace(/[^\d]/g, ''), lastId: 0, history: [], origin: null })
    return
  }
  const eventMatch = value.match(/event=([0-9_-]+)/)
  const lastMatch = value.match(/last=(\d+)/)
  commit({
    ...state,
    seedInput: seedMatch[1],
    lastId: lastMatch ? Number(lastMatch[1]) : 0,
    eventKey:
      eventMatch && (!knownEventKey || knownEventKey(eventMatch[1])) ? eventMatch[1] : state.eventKey,
    history: [],
    origin: null,
  })
}

/**
 * Roll the cell you clicked: the seed moves to that roll's slot seed and the
 * cat becomes your `last`. The tracker then re-anchors, so row 1 is your *next*
 * roll, which is the whole point, and why this isn't the same thing as the
 * highlight-only path trace.
 */
export function rollTo(cat: TrackCat, name: string): void {
  const after = seedAfter(cat)
  commit({
    ...state,
    origin: state.origin ?? { seed: state.seedInput, lastId: state.lastId },
    history: [
      ...state.history,
      { seed: state.seedInput, lastId: state.lastId, from: catNumber(cat), name },
    ],
    seedInput: String(after.seed),
    lastId: after.lastId,
  })
}

/** Step back one roll. */
export function undoRoll(): void {
  const previous = state.history[state.history.length - 1]
  if (!previous) return
  const history = state.history.slice(0, -1)
  commit({
    ...state,
    history,
    seedInput: previous.seed,
    lastId: previous.lastId,
    origin: history.length === 0 ? null : state.origin,
  })
}

/** Back to the seed you started the session with. */
export function resetRolls(): void {
  if (!state.origin) return
  commit({
    ...state,
    seedInput: state.origin.seed,
    lastId: state.origin.lastId,
    history: [],
    origin: null,
  })
}
