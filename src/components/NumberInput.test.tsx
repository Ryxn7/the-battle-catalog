// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, expect, it } from 'vitest'
import NpCalculator from './NpCalculator'
import NumberInput, { MAX_COUNT } from './NumberInput'

afterEach(cleanup)

/** Empties the field and types, one key at a time, after whatever it then shows. */
function retype(input: HTMLInputElement, text: string) {
  fireEvent.change(input, { target: { value: '' } })
  for (const key of text) fireEvent.change(input, { target: { value: input.value + key } })
}

let saved: number
function Field({ start, ...limits }: { start: number; min?: number; max?: number; emptyAs?: number }) {
  const [value, setValue] = useState(start)
  saved = value
  return <NumberInput aria-label="n" value={value} onChange={setValue} {...limits} />
}
const show = (props: Parameters<typeof Field>[0]) => {
  render(<Field {...props} />)
  return screen.getByLabelText<HTMLInputElement>('n')
}

it('shows what was typed, with no leading zero', () => {
  const input = show({ start: 7, emptyAs: 0 })
  retype(input, '12')
  expect([input.value, saved]).toEqual(['12', 12])
})

it('saves a cleared count as 0, and leaves a cleared level alone', () => {
  retype(show({ start: 7, emptyAs: 0 }), '')
  expect(saved).toBe(0)
  cleanup()
  const level = show({ start: 7, min: 1, max: 60 })
  retype(level, '')
  expect(saved).toBe(7)
  fireEvent.blur(level)
  expect(level.value).toBe('7')
})

it('does not write a minimum under the caret', () => {
  const input = show({ start: 8, min: 3, max: 20 })
  retype(input, '12')
  expect([input.value, saved]).toEqual(['12', 12])
  retype(input, '1')
  expect(saved).toBe(3)
  fireEvent.blur(input)
  expect(input.value).toBe('3')
})

it('never holds a count the database would refuse', () => {
  const input = show({ start: 0, emptyAs: 0 })
  retype(input, '99999999999')
  expect([input.value, saved]).toEqual([String(MAX_COUNT), MAX_COUNT])
})

it('works out the cost of the target level that was typed', () => {
  render(<NpCalculator />)
  const target = screen.getByLabelText<HTMLInputElement>('Target level')
  fireEvent.change(screen.getByLabelText('Current level'), { target: { value: '3' } })
  retype(target, '5')
  expect(target.value).toBe('5')
  expect(screen.getByText('Lv 3 → 5')).toBeTruthy()
})
