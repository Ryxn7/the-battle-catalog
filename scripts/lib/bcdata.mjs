// One place for "which game version" and "where BCData lives", shared by every
// fetcher so a version bump is a one-line change here plus loader.ts.
//
// SOURCE MOVE (2026-12): fieryhenry/BCData on GitHub was archived 2026-06-18
// (stuck at 14.7.0en). Its data now lives on the author's Forgejo:
//   https://git.battlecatsmodding.org/fieryhenry/BCData
// Layout changed with the move: versions sit under game_data/<region>/<version>
// and EN folders carry no "en" suffix — game_data/en/16.0.0/{DataLocal,resLocal}.
// Raw files: /fieryhenry/BCData/raw/branch/main/<path>.
//
// Listing: the contents API 504s on DataLocal (9000+ files), so directories are
// listed through the git-tree API, which pages at 1000 entries.

import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { existsSync } from 'node:fs'

/** The game release the bundled data targets. Folder: src/data/<GAME_VERSION>/. */
export const GAME_VERSION = '16.0.0'
/** The BCData dump the BCData-derived files are read from. */
export const BCDATA_REGION = 'en'
export const BCDATA_VERSION = '16.0.0'
/** Human-readable provenance label for meta.json `source` strings. */
export const BCDATA_LABEL = `fieryhenry/BCData ${BCDATA_REGION} ${BCDATA_VERSION} (git.battlecatsmodding.org)`

const HOST = 'https://git.battlecatsmodding.org'
const REPO = 'fieryhenry/BCData'
const VERSION_PATH = `game_data/${BCDATA_REGION}/${BCDATA_VERSION}`
export const BCDATA_BASE = `${HOST}/${REPO}/raw/branch/main/${VERSION_PATH}`
const API = `${HOST}/api/v1/repos/${REPO}`

const UA = { 'User-Agent': 'battlecats-companion data pipeline' }

export const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
export const DATA_DIR = path.join(ROOT, 'src', 'data', GAME_VERSION)

/** Raw URL of a file inside the version folder, e.g. 'DataLocal/unitbuy.csv'. */
export const bcdataUrl = (rel) => `${BCDATA_BASE}/${rel}`

/** Fetch a BCData file as text; throws on any non-200 (never returns a partial). */
export async function bcdataText(rel) {
  const res = await fetch(bcdataUrl(rel), { headers: UA })
  if (!res.ok) throw new Error(`BCData ${rel}: HTTP ${res.status}`)
  return res.text()
}

/**
 * File names directly inside a version subfolder ('DataLocal', 'resLocal').
 * Resolves the folder's tree sha, then pages the git-tree API until it has
 * total_count entries — and throws if it can't, rather than return a short list
 * that would make real stage files look missing.
 */
export async function listBcdataDir(dir) {
  const res = await fetch(`${API}/contents/${VERSION_PATH}?ref=main`, { headers: UA })
  if (!res.ok) throw new Error(`BCData listing ${VERSION_PATH}: HTTP ${res.status}`)
  const entry = (await res.json()).find((x) => x.name === dir && x.type === 'dir')
  if (!entry) throw new Error(`BCData ${VERSION_PATH} has no ${dir}/ folder`)

  const names = []
  let total = Infinity
  for (let page = 1; names.length < total; page++) {
    if (page > 100) throw new Error(`BCData listing ${dir}: runaway pagination`)
    const r = await fetch(`${API}/git/trees/${entry.sha}?per_page=1000&page=${page}`, { headers: UA })
    if (!r.ok) throw new Error(`BCData listing ${dir} page ${page}: HTTP ${r.status}`)
    const j = await r.json()
    total = j.total_count
    if (!j.tree?.length) break
    names.push(...j.tree.map((x) => x.path))
  }
  if (names.length !== total) throw new Error(`BCData listing ${dir}: got ${names.length} of ${total} entries`)
  return names
}

/**
 * Merge one section into meta.json without touching the others (several
 * scripts each own a section; a whole-file write from one would wipe the rest).
 * `top` sets top-level fields (only the roster script uses it).
 */
export async function updateMeta(section, value, top = {}) {
  await mkdir(DATA_DIR, { recursive: true })
  const metaPath = path.join(DATA_DIR, 'meta.json')
  const meta = existsSync(metaPath) ? JSON.parse(await readFile(metaPath, 'utf8')) : {}
  Object.assign(meta, top)
  if (section) meta[section] = value
  await writeFile(metaPath, JSON.stringify(meta, null, 2))
  return meta
}
