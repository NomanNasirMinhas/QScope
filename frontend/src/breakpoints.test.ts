import { describe, expect, test } from 'vitest'
import { neighbors, rebaseBreakpoints, startStep, toggleBreakpoint } from './breakpoints'
import type { Gate, Trace } from './trace'

function trace(...names: string[]): Trace {
  return {
    numQubits: 2,
    operations: names.map((name, i): Gate => ({ name, line: i + 4, qubits: [0], params: [] })),
    snapshots: [],
  }
}

describe('gate breakpoints', () => {
  test('keeps independent copies sorted numerically and toggles without duplicates', () => {
    const original = [3, 11]
    const updated = toggleBreakpoint(original, 7, 11)
    expect(updated).toEqual([3, 7, 11])
    expect(original).toEqual([3, 11])
    expect(toggleBreakpoint(updated, 3, 11)).toEqual([7, 11])
  })
  test('the input, nonexistent gates and fractional steps cannot be marked', () => {
    for (const step of [-1, 0, 0.5, 61]) expect(toggleBreakpoint([], step, 60)).toEqual([])
    expect(toggleBreakpoint([], 1, 0)).toEqual([])
  })
  test('never wraps or gets stuck on the selected stop', () => {
    const marks = [1, 4, 60]
    expect(neighbors(marks, 0)).toEqual({ previous: undefined, next: 1 })
    expect(neighbors(marks, 4)).toEqual({ previous: 1, next: 60 })
    expect(neighbors(marks, 9)).toEqual({ previous: 4, next: 60 })
    expect(neighbors(marks, 60)).toEqual({ previous: 4, next: undefined })
    expect(neighbors([], 0)).toEqual({ previous: undefined, next: undefined })
  })
  test('runs to the first stop, but pinning a reference retains the cursor, even at zero', () => {
    const result = {
      working: trace('h', 'x', 'z'),
      comparison: { firstStateStep: 2, firstProbabilityStep: null, steps: [] },
    }
    expect(startStep(result, [1, 3])).toBe(1)
    expect(startStep(result, [1, 3], 0)).toBe(0)
    expect(startStep(result, [1, 3], 2)).toBe(2)
    expect(startStep(result, [])).toBe(2)
    expect(startStep({ ...result, comparison: null }, [])).toBe(3)
    expect(startStep({ working: trace(), comparison: null }, [])).toBe(0)
  })
})

describe('successful reruns', () => {
  test('keeps the gate slot for a one-for-one correction or a comment edit', () => {
    const after = trace('h', 'id')
    after.operations[1].line += 5
    expect(rebaseBreakpoints([2], trace('h', 'z'), after)).toEqual([2])
  })
  test('inserting a gate shifts later stops, deleting a marked gate removes its stop', () => {
    const a = trace('h', 'z', 'x')
    const b = trace('h', 's', 'z', 'x')
    expect(rebaseBreakpoints([1, 2, 3], a, b)).toEqual([1, 3, 4])
    expect(rebaseBreakpoints([2, 3, 4], b, a)).toEqual([2, 3])
  })
  test('retains unambiguous anchors around repeated gates in both directions', () => {
    const a = trace('h', 'x', 'z')
    const b = trace('h', 'x', 'x', 'z')
    expect(rebaseBreakpoints([1, 2, 3], a, b)).toEqual([1, 4])
    expect(rebaseBreakpoints([1, 2, 3, 4], b, a)).toEqual([1, 3])
  })
  test('matches operands and angles in addition to gate names', () => {
    const a = trace('rx')
    const b = trace('rx', 'rx', 'rx')
    a.operations[0].params = [1]
    b.operations[0].params = [2]
    b.operations[1].params = [1]
    b.operations[2].params = [1]
    b.operations[2].qubits = [1]
    expect(rebaseBreakpoints([1], a, b)).toEqual([2])
  })
  test('drops unsafe stops on a width change, a rewrite or an empty trace', () => {
    const a = trace('x', 'z')
    expect(rebaseBreakpoints([1, 2], a, { ...a, numQubits: 1 })).toEqual([])
    expect(rebaseBreakpoints([1, 2], a, trace('s', 'z', 'h'))).toEqual([])
    expect(rebaseBreakpoints([1, 2], a, trace())).toEqual([])
  })
})
