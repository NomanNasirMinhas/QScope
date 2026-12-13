import { describe, expect, test } from 'vitest'
import { amplitude, explanation, inspect, ket, percent, phaseText } from './analysis'
import type { Complex } from './trace'

const a = Math.SQRT1_2
const bell: Complex[] = [
  [a, 0],
  [0, 0],
  [0, 0],
  [a, 0],
]

describe('Basis state inspector', () => {
  test('marks only the changed Bell amplitude at step 3', () => {
    const { rows, shared } = inspect(
      [
        [a, 0],
        [0, 0],
        [0, 0],
        [-a, 0],
      ],
      bell,
    )
    expect(rows.filter((r) => r.changed).map((r) => r.index)).toEqual([3])
    expect(phaseText(rows[3].phase)).toBe('π')
    expect(percent(rows[3].probability)).toBe('50%')
    expect(amplitude(rows[3].value)).toBe('−0.7071')
    expect(explanation(rows[3], { fidelity: 0, probabilityDistance: 0 }, shared)).toBe(
      'Phase changed by π. Probabilities still match.',
    )
  })

  test('a global rotation is not an amplitude change', () => {
    const { rows } = inspect(
      [
        [0, -a],
        [0, 0],
        [0, 0],
        [0, -a],
      ],
      bell,
    )
    expect(rows.every((r) => !r.changed)).toBe(true)
    expect(phaseText(rows[3].phase)).toBe('0')
  })

  test('zero components and disjoint supports have no relative shift', () => {
    const { rows, shared } = inspect(
      [
        [0, 0],
        [a, 0],
        [a, 0],
        [0, 0],
      ],
      bell,
    )
    expect(shared).toBe(-1)
    expect(rows.every((row) => row.changed && row.phase === null)).toBe(true)
    expect(rows[0].referenceProbability).toBeCloseTo(0.5)
    expect(rows[0].probability).toBe(0)
  })

  test('uses a shared anchor when initial support differs', () => {
    const { shared, rows } = inspect(
      [
        [0, 0],
        [0, 1],
      ],
      [
        [a, 0],
        [a, 0],
      ],
    )
    expect(shared).toBe(1)
    expect(rows[0].phase).toBeNull()
    expect(rows[1].phase).toBeCloseTo(0)
  })

  test('single runs preserve imaginary components and use rightmost q0', () => {
    const { rows } = inspect([
      [a, 0],
      [0, a],
      [0, 0],
      [0, 0],
    ])
    expect(ket(rows[1].index, 2)).toBe('|01⟩')
    expect(amplitude(rows[1].value)).toBe('+0.7071i')
    expect(rows[1].phase).toBeCloseTo(Math.PI / 2)
    expect(phaseText(rows[2].phase)).toBe('—')
  })

  test('rounding happens only at presentation', () => {
    expect(percent(0.9999999999999996)).toBe('100%')
    expect(percent(1e-7)).toBe('<0.01%')
    expect(percent(1e-34)).toBe('0%')
    expect(amplitude([2e-17, 0])).toBe('0.0000')
    expect(ket(4, 6)).toBe('|000100⟩')
  })
})
