/**
 * Invasion Stages — the full list, shared by fetch-enemy-data.mjs (enemies and
 * bosses) and fetch-stage-strategy.mjs (the wiki's strategy prose), so the two
 * pipelines can never disagree about which invasions exist.
 *
 * WHAT AN INVASION IS, and why none of these is a sub-chapter: an Invasion is an
 * alternate version of an *existing* stage that temporarily replaces it on the
 * map. It has no map of its own in the tracker's sense — it hijacks a stage
 * inside a sub-chapter we already list, and clearing it turns that stage back to
 * normal. So each one is appended as its host sub-chapter's final level, exactly
 * the way Filibuster already was.
 *
 * ENUMERATED, NOT GUESSED. The list is the wiki's own "Invasion Stage" page,
 * which is the canonical index for the mechanic (read 2026-08-03). It lists
 * seven entries: Zombie Outbreaks — a whole category, handled separately as the
 * `zombie` overlay in fetch-stage-data.mjs — plus the six single stages below.
 * Do not add an entry here off a name that merely contains "Invasion": event
 * stages like "Jumbo Invasion" and "Invasion of the Swamplord" are ordinary
 * Special stages, not Invasion Stages, and the tracker doesn't cover them.
 *
 * `claims` is the sub-chapter (or stage location) the wiki page states for
 * itself. Both scripts check it against the sub-chapter we're filing the stage
 * under, so a wiki rename shows up as a hard failure instead of silently
 * attaching one fight's enemies and strategy to another. Three of the pages use
 * {{Stage Info}} and carry a `sub-chapter` field; the other three use
 * {{Story Info}}, whose equivalent is `stage location`.
 */

/** @typedef {{ sub: string, name: string, title: string, claims: string }} Invasion */

/** @type {Invasion[]} */
export const INVASIONS = [
  // Hijacks 1 random stage of Cats of the Cosmos Ch. 3. Rewards Filibuster Cat X.
  {
    sub: 'main_3008',
    name: 'Filibuster Invasion',
    title: 'Filibuster Invasion (Cats of the Cosmos)',
    claims: 'Cats of the Cosmos',
  },
  // The same fight during a Zombie Outbreak, so it lands on the zombie layer's
  // Ch. 3 rather than the normal one. Rewards Metafilibuster's talents.
  {
    sub: 'zombie_22002',
    name: 'Filibuster Invasion (Outbreak)',
    title: 'Filibuster Invasion (Cats of the Cosmos)/Outbreak',
    claims: 'Cats of the Cosmos',
  },
  // 4-crown Eldritch Forces, the last Stories of Legend sub-chapter. Idi:Re
  // debuts here; clearing it unlocks Idi:N.
  {
    sub: 'sol_48',
    name: 'Eldritch Forces Invasion',
    title: 'Eldritch Forces/Invasion',
    claims: 'Laboratory of Relics',
  },
  // 1-crown The Face of God. Introduces Idi:Ne and unlocks Idi:N's True Form.
  {
    sub: 'ul_13035',
    name: 'The Face of God Invasion',
    title: 'The Face of God/Invasion',
    claims: 'Ancient Forest Labyrinth',
  },
  // 4-crown Revival of Origin, the last Uncanny Legends sub-chapter. Rewards
  // Master of Life Dr. Nova.
  {
    sub: 'ul_13048',
    name: 'Revival of Origin Invasion',
    title: 'Revival of Origin/Invasion',
    claims: 'Sacred Forest',
  },
  // Mount Aku (Mount Fuji in JP). Rewards Jagando Jr. and permanently disables
  // the Aku Altar's + -level lockout.
  {
    sub: 'aku_30000',
    name: 'Mount Aku Invasion',
    title: 'Mount Aku (Aku Realm)/Invasion',
    claims: 'The Aku Realms',
  },
]

/** sub-chapter id -> its invasions, in the order they should be appended. */
export const invasionsBySub = () => {
  /** @type {Map<string, Invasion[]>} */
  const out = new Map()
  for (const inv of INVASIONS) {
    const list = out.get(inv.sub)
    if (list) list.push(inv)
    else out.set(inv.sub, [inv])
  }
  return out
}

/** "sub-chapter id|level name" -> the wiki page title, for the strategy join. */
export const invasionTitleByLevel = () =>
  new Map(INVASIONS.map((inv) => [`${inv.sub}|${inv.name}`, inv.title]))

/**
 * Loose equality for a sub-chapter name: the invasion pages name the campaign
 * ("Cats of the Cosmos") where our sub-chapter names the chapter ("Cats of the
 * Cosmos Ch. 3"), so containment either way is the right test — but only after
 * normalising, so this can't accept two genuinely different places.
 */
const norm = (s) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()

/**
 * Does the wiki page agree it belongs to `subName`? `stated` is the page's own
 * `sub-chapter` field, falling back to `stage location`. Returns true when the
 * page states nothing (there is then nothing to contradict); callers report
 * that case separately if they care.
 */
export function invasionBelongsTo(stated, subName) {
  if (!stated) return true
  const [a, b] = [norm(stated), norm(subName)]
  return a === b || a.includes(b) || b.includes(a)
}
