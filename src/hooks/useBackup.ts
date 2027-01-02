import { useMemo } from 'react'
import { useAuth } from '../lib/auth'
import type { Backup } from '../lib/backup'
import { DEMO_USER } from '../lib/demo'
import { NO_POSITION } from '../lib/seedState'
import { storeFor } from '../lib/tableStore'
import { seedTable } from './useSeedSession'
import { catTable, defaultRow, type UserCat, type UserCatPatch } from './useUserCats'
import { materialTable } from './useUserMaterials'
import { resourceTable, type UserResources } from './useUserResources'
import { stageTable } from './useUserStages'
import { talentTable } from './useUserTalents'

/** Every table a backup holds. Sharing and friends are left out: they are not progress. */
function storesOf(userId: string) {
  return {
    cats: storeFor(catTable, userId),
    talents: storeFor(talentTable, userId),
    materials: storeFor(materialTable, userId),
    stages: storeFor(stageTable, userId),
    resources: storeFor(resourceTable, userId),
    seed: storeFor(seedTable, userId),
  }
}

/** The columns in which a cat differs from the one wanted. */
function catPatch(now: UserCat | undefined, wanted: UserCat): UserCatPatch | null {
  const { cat_id, ...columns } = wanted
  const before = now ?? defaultRow(cat_id)
  const changed = Object.entries(columns).filter(([k, v]) => before[k as keyof UserCat] !== v)
  if (changed.length === 0) return null
  // A new row needs all of them: the database's own default for `owned` is true.
  return now ? Object.fromEntries(changed) : columns
}

/** The edits that turn `now` into `wanted`, where a missing key counts as 0. */
const countEdits = (now: ReadonlyMap<string, number>, wanted: ReadonlyMap<string, number>) =>
  [...new Set([...now.keys(), ...wanted.keys()])]
    .filter((id) => (now.get(id) ?? 0) !== (wanted.get(id) ?? 0))
    .map((id): [string, number] => [id, wanted.get(id) ?? 0])

/** Reads the signed-in player's data as one backup, and puts one back. */
export function useBackup() {
  const { session, demo } = useAuth()
  const userId = session?.user.id ?? (demo ? DEMO_USER : undefined)

  return useMemo(() => {
    /**
     * What the server has right now. Rejects when any table can't be read: what
     * is on screen may be older, or a failed load that looks empty.
     */
    async function read(): Promise<Backup> {
      if (!userId) throw new Error('You are signed out.')
      const stores = storesOf(userId)
      const [cats, talents, materials, stages, resources, seed] = await Promise.all([
        stores.cats.fresh(),
        stores.talents.fresh(),
        stores.materials.fresh(),
        stores.stages.fresh(),
        stores.resources.fresh(),
        stores.seed.fresh(),
      ])
      const position = seed.get('row')
      const { cat_food, rare_tickets, platinum_tickets, legend_tickets = 0 } = resources.get('row')!
      return {
        savedAt: new Date().toISOString(),
        sample: userId === DEMO_USER,
        cats,
        talents,
        materials,
        stages: new Map([...stages].filter(([, stars]) => stars > 0)),
        resources: { cat_food, rare_tickets, platinum_tickets, legend_tickets },
        seed: position?.seedInput ? position : null,
      }
    }

    /**
     * Makes the player's data what the backup holds, and resolves with what it
     * was before. Compared with the server's rows, not the screen's, so nothing
     * another device saved is missed. Nothing changes unless all of them load.
     */
    async function restore(backup: Backup, { undo = false } = {}): Promise<Backup> {
      const before = await read()
      const stores = storesOf(userId!)
      stores.cats.edit((now) =>
        [...new Set([...now.keys(), ...backup.cats.keys()])].flatMap((id): [number, UserCatPatch][] => {
          const patch = catPatch(now.get(id), backup.cats.get(id) ?? defaultRow(id))
          return patch ? [[id, patch]] : []
        }),
      )
      stores.talents.edit((now) =>
        [...new Map([...now, ...backup.talents])].flatMap(([key, row]) => {
          const level = backup.talents.get(key)?.level ?? 0
          return level === (now.get(key)?.level ?? 0) ? [] : [[key, { ...row, level }]]
        }),
      )
      stores.materials.edit((now) => countEdits(now, backup.materials))
      stores.stages.edit((now) => countEdits(now, backup.stages))
      stores.resources.edit((now) => {
        const row = now.get('row')!
        // Only columns the database has (see useUserResources).
        const changed = Object.entries(backup.resources).filter(
          ([k, n]) => k in row && row[k as keyof UserResources] !== n,
        )
        return changed.length > 0 ? [['row', Object.fromEntries(changed)]] : []
      })
      // The game's seed has moved on with every roll since, so an old one would
      // show the wrong cats. It is only worth having when there is none, and
      // then undoing takes it out again.
      if (undo ? !backup.seed && before.seed : backup.seed && !before.seed) {
        stores.seed.edit((now) => (now.get('row') === null ? [] : [['row', backup.seed ?? NO_POSITION]]))
      }
      return before
    }

    return { userId, demo, read, restore }
  }, [userId, demo])
}
