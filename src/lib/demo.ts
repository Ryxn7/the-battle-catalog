import type { Friend } from './friends'
import type { SeedPosition } from './seedState'

/**
 * The demo: a made-up account for looking around without signing in. It has no
 * session, so the database would refuse it anyway, but nothing is ever asked:
 * its rows come from a file and its edits stay in memory (see tableStore.ts).
 */
export const DEMO_USER = 'demo'

export interface SampleAccount {
  /** [cat id, form, level, plus level], all owned. */
  cats: [number, number, number, number][]
  /** [cat id, talent id, level] */
  talents: [number, number, number][]
  materials: Record<string, number>
  /** Crown stars by sub-chapter id. */
  stages: Record<string, number>
  resources: {
    cat_food: number
    rare_tickets: number
    platinum_tickets: number
    legend_tickets: number
  }
  seed: SeedPosition
  friends: (Friend & { id: string })[]
}

/** Its own download, so nobody pays for it outside the demo. */
export const loadSample = (): Promise<SampleAccount> =>
  import('../data/sampleAccount.json').then((m) => m.default as unknown as SampleAccount)

/** Kept for this browser tab, so a reload stays in the demo. */
const KEY = 'demo'

export function wasInDemo(): boolean {
  try {
    return sessionStorage.getItem(KEY) !== null
  } catch {
    return false
  }
}

export function rememberDemo(on: boolean): void {
  try {
    if (on) sessionStorage.setItem(KEY, '1')
    else sessionStorage.removeItem(KEY)
  } catch {
    /* storage is blocked, so a reload just leaves the demo */
  }
}
