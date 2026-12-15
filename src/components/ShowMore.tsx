/**
 * Whole gacha pools that fit inside a budget of `limit` cats, pools are never
 * split, so a pool is never rendered half-empty under its own count. Always
 * returns at least one pool, and naturally returns them all when the section is
 * already smaller than the budget (Legend Rare, where every cat is its own pool).
 *
 * The expander control that used to live here is now `ShowMoreButton` in
 * `ui.tsx`, alongside the other disclosure shapes it has to stay consistent with.
 */
export function previewPools<T extends { cats: unknown[] }>(groups: T[], limit: number): T[] {
  const out: T[] = []
  let count = 0
  for (const g of groups) {
    if (out.length > 0 && count + g.cats.length > limit) break
    out.push(g)
    count += g.cats.length
  }
  return out
}
