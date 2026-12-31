// Exercises the real buildUpgradeQueue against a "owns everything, zero NP
// spent" roster and prints the ranking, so the queue order can be reviewed
// without clicking through the app.
//
// Run:  node scripts/run-ts.mjs scripts/verify-talent-queue.ts
import { cats, talentPriorityData, talentsFor } from '../src/data/loader'
import { buildUltraQueue, buildUnrankedPlans, buildUpgradeQueue } from '../src/lib/optimizer'

const owned = cats.filter((c) => talentPriorityData.priorities[String(c.id)])
// Nothing unlocked yet, and every threat checkpoint cleared, so gated resists
// are judged on merit rather than hidden by progress.
const cleared = new Set(['main_3000', 'main_3003', 'main_3006', 'ul_13000'])
const queue = buildUpgradeQueue(owned, () => 0, cleared)

console.log(`roster: ${owned.length} cats with community-scored talents`)
console.log(`queue : ${queue.length} rows\n`)

const head = ['#', 'cat — talent', 'rar', 'tier', 'score', 'NP', 'lv', 'only vs']
console.log(head[0].padStart(3), head[1].padEnd(42), head[2].padEnd(3), head[3].padEnd(7), head[4].padStart(5), head[5].padStart(4), head[6].padStart(3), head[7])
for (const [i, it] of queue.slice(0, 25).entries()) {
  console.log(
    String(i + 1).padStart(3),
    `${it.catName} — ${it.talent.name}`.slice(0, 42).padEnd(42),
    it.rarity.padEnd(3),
    String(it.tier ?? '-').padEnd(7),
    String(it.score ?? '-').padStart(5),
    String(it.bundleNpToTarget ?? it.npToTarget).padStart(4),
    String(it.targetLevel).padStart(3),
    it.onlyVs ?? '',
  )
}

const at = (cat: string, talent: string) => {
  const i = queue.findIndex((q) => q.catName === cat && q.talent.name === talent)
  return i < 0 ? null : { rank: i + 1, item: queue[i] }
}
const crit = at('Catasaurus', 'Critical')
const angel = at('Sanzo Cat', 'Attacks Angel')
console.log('\n--- the case that started this ---')
console.log(`Catasaurus Critical    : rank ${crit?.rank}  score ${crit?.item.score}  ${crit?.item.npToTarget} NP`)
console.log(`Sanzo Cat Attacks Angel: rank ${angel?.rank}  score ${angel?.item.score}  ${angel?.item.npToTarget} NP  (only vs ${angel?.item.onlyVs})`)
if (!crit || !angel || crit.rank >= angel.rank) {
  console.error('\nFAIL: Catasaurus Critical must outrank Sanzo Attacks Angel')
  process.exit(1)
}
console.log('\nOK: Critical outranks Attacks Angel')

if (queue.some((q) => q.isUltra)) {
  console.error('FAIL: Ultra Talents must not appear in the main NP queue')
  process.exit(1)
}
console.log('OK: main queue is free of Ultra Talents')

// ---- Ultra Talents (separate: Lv.60 gated, no community scores) -------------
const ultra = buildUltraQueue(
  cats.filter((c) => c.rarity === 'UR' || c.rarity === 'LR'),
  () => 0,
  cleared,
)
console.log(`\n--- Ultra Talents (${ultra.length} cats) ---`)
console.log('  # cat'.padEnd(32), 'base -> UT', ' steps', '     NP')
for (const [i, p] of ultra.entries()) {
  console.log(
    String(i + 1).padStart(3),
    p.catName.slice(0, 27).padEnd(28),
    `${p.baseTier ?? '-'} -> ${p.ultraTier ?? '-'}`.padEnd(11),
    String(p.tierSteps).padStart(5),
    String(p.npRemaining).padStart(7),
    p.tierSteps <= 0 ? '  <- buys no tier movement' : '',
  )
}
const noGain = ultra.filter((p) => p.tierSteps <= 0)
console.log(`\n${noGain.length} of ${ultra.length} Ultra Talents buy no tier movement.`)

// ---- Unranked cats (talents, but no community score) -----------------------
const check = (ok: boolean, label: string) => {
  if (!ok) {
    console.error(`FAIL: ${label}`)
    process.exit(1)
  }
  console.log(`OK: ${label}`)
}
const everyCat = buildUpgradeQueue(cats, () => 0, cleared)
const unranked = buildUnrankedPlans(cats, () => 0, cleared)
const withTalents = cats.filter((c) => talentsFor(c.id).length > 0)
const unscored = withTalents.filter((c) => !talentPriorityData.priorities[String(c.id)])
console.log(`\n--- Unranked cats (${unranked.length} of ${withTalents.length} with talents) ---`)
check(
  unranked.length === unscored.length &&
    unscored.every((c) => unranked.some((p) => p.cat.id === c.id)),
  'every cat with talents but no score is listed exactly once',
)
check(
  unranked.every((p) => p.items.every((i) => i.score === null && i.tier === null)),
  'no unranked talent carries a score or tier',
)
check(
  everyCat.every((q) => !unranked.some((p) => p.cat.id === q.catId)),
  'no unranked cat is in the main queue',
)
check(
  unranked.every((p) => p.items.length === talentsFor(p.cat.id).length && !p.items.some((i) => i.isUltra)),
  'unranked cats list all their regular talents and leave Ultra Talents to their own section',
)

const [first] = unranked
const maxed = buildUnrankedPlans(
  cats,
  (cid, tid) =>
    cid === first.cat.id ? talentsFor(cid).find((t) => t.id === tid)!.maxLevel : 0,
  cleared,
)
check(
  maxed.length === unranked.length &&
    maxed.at(-1)!.cat.id === first.cat.id &&
    maxed.at(-1)!.npRemaining === 0,
  'a fully maxed cat stays listed, last, with 0 NP left',
)
check(buildUnrankedPlans([], () => 0, cleared).length === 0, 'no owned cats, no unranked plans')
