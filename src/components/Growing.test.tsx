// @vitest-environment jsdom
import { act, cleanup, render } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import Growing from './Growing'

beforeEach(() => void vi.useFakeTimers())
afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

const list = (n: number) => (
  <Growing items={Array.from({ length: n }, (_, i) => i)} first={10} itemKey={(i) => i}>
    {(i) => <p>{i}</p>}
  </Growing>
)
const drawn = (c: HTMLElement) => c.querySelectorAll('p').length
/** One batch per step: React only applies an update when its act() ends. */
const settle = async () => {
  for (let i = 0; i < 10; i++) await act(() => vi.advanceTimersByTimeAsync(20))
}

it('draws a screenful at once and then everything', async () => {
  const { container } = render(list(95))
  expect(drawn(container)).toBe(10)
  await settle()
  expect(drawn(container)).toBe(95)
})

it('does not redraw a long list in one go after a short one', async () => {
  const { container, rerender } = render(list(95))
  await settle()
  rerender(list(20))
  expect(drawn(container)).toBe(20)
  rerender(list(95))
  expect(drawn(container)).toBe(20)
  await settle()
  expect(drawn(container)).toBe(95)
})
