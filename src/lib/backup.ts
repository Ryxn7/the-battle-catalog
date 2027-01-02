import type { UserCat } from '../hooks/useUserCats'
import type { UserResources } from '../hooks/useUserResources'
import type { UserTalent } from '../hooks/useUserTalents'
import type { SeedPosition } from './seedState'

/**
 * The backup file: what a player entered by hand, and nothing about who they
 * are. Loading one replaces real data, so a file is read strictly. One bad
 * value refuses all of it, because half a backup is worse than none.
 */
export interface Backup {
  /** ISO time. */
  savedAt: string
  /** Made in the demo, so its cats are made up. */
  sample: boolean
  cats: ReadonlyMap<number, UserCat>
  talents: ReadonlyMap<string, UserTalent>
  materials: ReadonlyMap<string, number>
  /** Crown stars by sub-chapter id. */
  stages: ReadonlyMap<string, number>
  resources: UserResources
  /** null when no seed was set. */
  seed: SeedPosition | null
}

const APP = 'the-battle-catalog'
/**
 * Players keep these files for years. Raise this when the format changes, and
 * go on reading every older version.
 */
const VERSION = 1

export function writeBackup(backup: Backup): string {
  return JSON.stringify({
    app: APP,
    version: VERSION,
    savedAt: backup.savedAt,
    sample: backup.sample,
    cats: [...backup.cats.values()].map((c) => [c.cat_id, c.owned, c.form, c.level, c.plus_level]),
    talents: [...backup.talents.values()].map((t) => [t.cat_id, t.talent_id, t.level]),
    materials: Object.fromEntries(backup.materials),
    stages: Object.fromEntries(backup.stages),
    resources: backup.resources,
    seed: backup.seed,
  })
}

/* ── Reading ─────────────────────────────────────────────────────────────── */

const NOT_A_BACKUP = 'This file isn’t a backup from The Battle Catalog, or it was cut off.'
const NEWER = 'This backup comes from a newer version of the site. Reload the page and try again.'
const DAMAGED = 'This backup is damaged, so it can’t be loaded.'

/** The largest number the database's integer columns hold. */
const MAX_INT = 2 ** 31 - 1

function check(ok: boolean, message = DAMAGED): asserts ok {
  if (!ok) throw new Error(message)
}

function whole(value: unknown, min = 0, max = MAX_INT): number {
  check(Number.isInteger(value) && (value as number) >= min && (value as number) <= max)
  return value as number
}

function object(value: unknown): Record<string, unknown> {
  check(typeof value === 'object' && value !== null && !Array.isArray(value))
  return value as Record<string, unknown>
}

/** Rows of a fixed length, as a map in which no key comes twice. */
function rows<K, V>(value: unknown, length: number, read: (row: unknown[]) => [K, V]): Map<K, V> {
  check(Array.isArray(value))
  const map = new Map(
    value.map((row) => {
      check(Array.isArray(row) && row.length === length)
      return read(row)
    }),
  )
  check(map.size === value.length)
  return map
}

const counts = (value: unknown, min: number, max: number) =>
  new Map(Object.entries(object(value)).map(([id, n]) => [id, whole(n, min, max)]))

function digits(value: unknown): string {
  check(typeof value === 'string' && /^\d{1,15}$/.test(value))
  return value
}

function readSeed(value: unknown): SeedPosition | null {
  if (value === null) return null
  const { seedInput, lastId, history } = object(value)
  check(Array.isArray(history))
  return {
    seedInput: digits(seedInput),
    lastId: whole(lastId),
    history: history.map((entry) => {
      const { seed, lastId, from, name } = object(entry)
      check(typeof from === 'string' && typeof name === 'string')
      return { seed: digits(seed), lastId: whole(lastId), from, name }
    }),
  }
}

/** Throws an error worth showing when any part of the file is not as written. */
export function readBackup(text: string): Backup {
  let file: Record<string, unknown>
  try {
    file = object(JSON.parse(text.replace(/^\ufeff/, '')))
  } catch {
    throw new Error(NOT_A_BACKUP)
  }
  check(file.app === APP, NOT_A_BACKUP)
  check(whole(file.version, 1) <= VERSION, NEWER)
  const { savedAt, sample, resources } = file
  check(typeof savedAt === 'string' && !Number.isNaN(Date.parse(savedAt)))
  check(typeof sample === 'boolean')
  const { cat_food, rare_tickets, platinum_tickets, legend_tickets } = object(resources)
  // The limits are the database's own (supabase/migrations).
  return {
    savedAt,
    sample,
    cats: rows(file.cats, 5, ([id, owned, form, level, plus]) => {
      check(typeof owned === 'boolean')
      const cat_id = whole(id)
      return [
        cat_id,
        { cat_id, owned, form: whole(form, 0, 3), level: whole(level, 1, 60), plus_level: whole(plus, 0, 120) },
      ]
    }),
    talents: rows(file.talents, 3, ([cat, talent, level]) => {
      const row = { cat_id: whole(cat), talent_id: whole(talent), level: whole(level) }
      return [`${row.cat_id}:${row.talent_id}`, row]
    }),
    materials: counts(file.materials, 0, MAX_INT),
    stages: counts(file.stages, 1, 4),
    resources: {
      cat_food: whole(cat_food),
      rare_tickets: whole(rare_tickets),
      platinum_tickets: whole(platinum_tickets),
      legend_tickets: whole(legend_tickets),
    },
    seed: readSeed(file.seed),
  }
}
