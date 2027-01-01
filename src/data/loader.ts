// The one import path for static game data. Each data file lives in its own
// module under ./parts and is only re-exported here, so a page downloads just
// the files it uses. Keep it that way: anything DEFINED in this file, or a part
// that imports a JSON file it doesn't need, lands in every page's download.
//
// To retarget a new game release: re-run the fetch scripts (see README), then
// update the version in the import paths under ./parts.
export * from './parts/cats'
export * from './parts/talents'
export * from './parts/materials'
export * from './parts/evolutions'
export * from './parts/combos'
export * from './parts/stages'
export * from './parts/priority'
export * from './parts/tiers'
export * from './parts/abilities'
export * from './parts/enemies'
export * from './parts/stageEnemies'
export * from './parts/pools'
export * from './parts/labels'
export * from './parts/strategy'
