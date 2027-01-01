import { memo, startTransition, useEffect, useState, type Key, type ReactNode } from 'react'

/** Skips the items already drawn when only the count changed: `render` is then the same function. */
const Item = memo(function Item<T>({
  item,
  index,
  render,
}: {
  item: T
  index: number
  render: (item: T, index: number) => ReactNode
}) {
  return render(item, index)
}) as <T>(props: {
  item: T
  index: number
  render: (item: T, index: number) => ReactNode
}) => ReactNode

/**
 * A long list that draws its first items at once and the rest right after, a
 * batch at a time. Drawing hundreds of cards in one go froze the page on every
 * search and tab switch, mostly for cards far below the screen.
 *
 * Batches are transitions, so typing or tapping interrupts them. Everything ends
 * up on the page, so find-in-page still works. Counts and bulk actions belong to
 * the full list: compute them from `items`, never from what is drawn.
 */
export default function Growing<T>({
  items,
  first,
  step = first * 2,
  itemKey,
  restartOn,
  children,
}: {
  items: readonly T[]
  /** Enough to fill a screen. */
  first: number
  step?: number
  itemKey: (item: T) => Key
  /** A search: when it changes, this is a new list, so only its first items are drawn at once. */
  restartOn?: string
  children: (item: T, index: number) => ReactNode
}) {
  const [count, setCount] = useState(first)
  const [length, setLength] = useState(items.length)
  if (length !== items.length) {
    setLength(items.length)
    // A list that got longer starts from what was already drawn.
    setCount(Math.max(first, Math.min(count, length)))
  }

  const [list, setList] = useState(restartOn)
  if (list !== restartOn) {
    setList(restartOn)
    setCount(first)
  }

  const more = count < items.length
  useEffect(() => {
    if (!more) return
    // After the frame that shows this batch, not before it.
    const timer = setTimeout(() => startTransition(() => setCount((n) => n + step)))
    return () => clearTimeout(timer)
  }, [more, count, step])

  return (more ? items.slice(0, count) : items).map((item, i) => (
    <Item key={itemKey(item)} item={item} index={i} render={children} />
  ))
}
