// Chapters and sub-chapters, and how clears are counted.
import stageEnemyIdsJson from '../16.0.0/stageEnemyIds.json'
import stagesJson from '../16.0.0/stages.json'
import type { StageCategory, StageSubChapter, StagesFile } from '../types'

export const stagesData = stagesJson as unknown as StagesFile
export const stageCategories: StageCategory[] = stagesData.categories

/**
 * Every sub-chapter id that is still in the game. Retired ones (PONOS removed
 * them, see `StageSubChapter.retired`) are still LISTED on the Stages tab, but
 * they can't be cleared any more, so they sit outside every total.
 */
export const subChapterIds: ReadonlySet<string> = new Set(
  stageCategories.flatMap((c) => c.subChapters.filter((s) => !s.retired).map((s) => s.id)),
)

/** The denominator for "N of M sub-chapters cleared": active ones only. */
export const trackedSubChapterTotal = subChapterIds.size

/** Sub-chapter by id, retired ones included (for "replaced by X" labels). */
export const subChapterById: ReadonlyMap<string, StageSubChapter> = new Map(
  stageCategories.flatMap((c) => c.subChapters.map((s) => [s.id, s] as const)),
)

/**
 * How many of a user's cleared ids are sub-chapters still in the game. Saved rows
 * outlive the data: PONOS removes content (EN 15.2 retired Growing Yellow to Green,
 * growing_14000-14004) and old ids linger, so `cleared.size` can exceed the
 * total. Count the intersection; never delete the user's rows to fix a number.
 * Retired sub-chapters keep their rows and still SHOW as cleared, faded.
 */
export function countTrackedClears(cleared: ReadonlySet<string>): number {
  let n = 0
  for (const id of cleared) if (subChapterIds.has(id)) n++
  return n
}

const withDetails: ReadonlySet<string> = new Set(stageEnemyIdsJson)

/**
 * Whether `stageEnemyInfo` has an entry for this sub-chapter. Ones newer than
 * that data have none, so their Stages button is hidden. Lives here, apart
 * from that data, so the Stages tab can ask without downloading it.
 */
export const hasStageDetails = (id: string): boolean => withDetails.has(id)
