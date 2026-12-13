import { describe, expect, test } from 'vitest'
import { localDistance, reduceQubit, type Vector } from './qubit'
import type { Complex } from './trace'

const a = Math.SQRT1_2
const zero: Complex = [0, 0]

describe('one-qubit partial trace', () => {
  test.each<[string, Complex[], Vector]>([
    ['0', [[1, 0], zero], [0, 0, 1]],
    ['1', [zero, [1, 0]], [0, 0, -1]],
    [
      '+',
      [
        [a, 0],
        [a, 0],
      ],
      [1, 0, 0],
    ],
    [
      '−',
      [
        [a, 0],
        [-a, 0],
      ],
      [-1, 0, 0],
    ],
    [
      '+i',
      [
        [a, 0],
        [0, a],
      ],
      [0, 1, 0],
    ],
    [
      '−i',
      [
        [a, 0],
        [0, -a],
      ],
      [0, -1, 0],
    ],
  ])('places |%s⟩ on the correct pole', (_, values, expected) => {
    const state = reduceQubit(values, 0)
    state.vector.forEach((v, i) => expect(v).toBeCloseTo(expected[i], 12))
    expect(state.purity).toBeCloseTo(1)
    expect(state.entropy).toBeCloseTo(0)
    expect(state.entangled).toBe(false)
  })

  test('keeps the conjugate off-diagonal and ignores global phase', () => {
    const state = reduceQubit(
      [
        [a, 0],
        [0, a],
      ],
      0,
    )
    expect(state.matrix[0][1][1]).toBeCloseTo(-0.5)
    expect(state.matrix[1][0][1]).toBeCloseTo(0.5)
    expect(
      reduceQubit(
        [
          [0, a],
          [-a, 0],
        ],
        0,
      ).matrix,
    ).toEqual(state.matrix)
  })

  test('the phase-flipped Bell pair has the same marginals on either wire', () => {
    for (const q of [0, 1]) {
      const plus = reduceQubit([[a, 0], zero, zero, [a, 0]], q)
      const minus = reduceQubit([[a, 0], zero, zero, [-a, 0]], q)
      expect(localDistance(plus.vector, minus.vector)).toBe(0)
      expect(plus).toMatchObject({ purity: 0.5, entropy: 1, entangled: true, maximallyMixed: true })
      expect(plus.matrix[0][0][0]).toBe(0.5)
      expect(plus.matrix[1][1][0]).toBe(0.5)
    }
  })

  test('tracks a partially entangled pair and an independent middle wire', () => {
    const state: Complex[] = [[Math.sqrt(0.75), 0], zero, zero, zero, zero, [0, 0.5], zero, zero]
    for (const q of [0, 2]) {
      const row = reduceQubit(state, q)
      expect(row.radius).toBeCloseTo(0.5, 12)
      expect(row.purity).toBeCloseTo(0.625, 12)
      expect(row.entropy).toBeCloseTo(0.8112781244591328, 12)
      expect(row.entangled).toBe(true)
      expect(row.maximallyMixed).toBe(false)
    }
    expect(reduceQubit(state, 1).entangled).toBe(false)
  })

  test('the rightmost bit is q0 even at maximum width', () => {
    const state = Array<Complex>(64).fill(zero)
    state[1] = [1, 0]
    expect(reduceQubit(state, 0).vector[2]).toBe(-1)
    expect(reduceQubit(state, 5).vector[2]).toBe(1)
    expect(localDistance(reduceQubit(state, 5).vector, reduceQubit(state, 0).vector)).toBe(1)
  })

  test('sums both coherences in an asymmetric complex state', () => {
    const state: Complex[] = [
      [0.5, 0],
      [0, 0.5],
      [0.5, 0],
      [0.5, 0],
    ]
    const q0 = reduceQubit(state, 0)
    expect(q0.matrix[0][1]).toEqual([0.25, -0.25])
    expect(q0.vector).toEqual([0.5, 0.5, 0])
    expect(q0.purity).toBeCloseTo(0.75)
    expect(reduceQubit(state, 1).matrix[0][1]).toEqual([0.25, 0.25])
  })

  test('rejects nonexistent wires, non-binary dimensions and a zero state', () => {
    expect(() => reduceQubit([[1, 0], zero], 1)).toThrow(RangeError)
    expect(() => reduceQubit([zero, zero, zero], 0)).toThrow(RangeError)
    expect(() => reduceQubit([zero, zero], 0)).toThrow(RangeError)
  })
})
