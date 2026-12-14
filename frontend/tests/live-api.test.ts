import { neighbors, rebaseBreakpoints, startStep } from '../src/breakpoints'
import { afterAll, beforeAll, expect, test, vi } from 'vitest'
import { reduceQubit, localDistance } from '../src/qubit'
import { inspect } from '../src/analysis'
import { examples, simulate, type Session } from '../src/trace'

// Node needs a page origin for relative requests. Keep the real HTTP request,
// including the Vite proxy, FastAPI validation and the Python simulator.
const http = globalThis.fetch
beforeAll(() => {
  vi.stubGlobal('fetch', (path: string, init: RequestInit) => {
    expect(path).toBe('/api/trace')
    return http(new URL(path, 'http://127.0.0.1:5173'), init)
  })
})
afterAll(() => {
  vi.unstubAllGlobals()
})

function example(name: string) {
  const session = examples.find((item) => item.file.name === name)
  if (!session) throw new Error('Missing example ' + name)
  return session
}
const run = (session: Session) => simulate(session, AbortSignal.timeout(5000))
const flip = example('phase_error.qasm')

test('the default inspector finds the hidden sign change two gates before interference', async () => {
  const { working, reference, comparison } = await run(flip)
  expect(comparison).toMatchObject({ firstStateStep: 3, firstProbabilityStep: 5 })
  expect(working.operations[2]).toMatchObject({ line: 7, name: 'z' })
  expect(reference?.operations[2].name).toBe('id')
  const { rows } = inspect(working.snapshots[3].amplitudes, reference?.snapshots[3].amplitudes)
  expect(rows.filter((row) => row.changed).map((row) => row.index)).toEqual([3])
  expect(rows[3].probability).toBeCloseTo(0.5)
  expect(Math.abs(rows[3].phase!)).toBeCloseTo(Math.PI)
})

test('the local Bell states agree at the first global phase difference', async () => {
  const { working, reference, comparison } = await run(flip)
  expect(comparison!.steps[3].fidelity).toBeCloseTo(0)
  for (const q of [0, 1]) {
    const left = reduceQubit(reference!.snapshots[3].amplitudes, q)
    const right = reduceQubit(working.snapshots[3].amplitudes, q)
    expect(localDistance(left.vector, right.vector)).toBeCloseTo(0)
    expect(right.entropy).toBeCloseTo(1)
  }
})

test('the qubit tour enters the Bloch ball and returns to a complex pure state', async () => {
  const { working } = await run(example('qubit_tour.qasm'))
  const q0 = working.snapshots.map(({ amplitudes }) => reduceQubit(amplitudes, 0))
  const q1 = working.snapshots.map(({ amplitudes }) => reduceQubit(amplitudes, 1))
  expect(q0.map((s) => s.entangled)).toEqual([false, false, false, true, false])
  expect(q0[3].entropy).toBeCloseTo(0.811278, 6)
  expect(q1[3].entropy).toBeCloseTo(q0[3].entropy, 12)
  expect(q0[3].vector[2]).toBeCloseTo(0.5)
  expect(q0[4].vector[0]).toBeCloseTo(Math.sqrt(3 / 8))
  expect(q0[4].vector[1]).toBeCloseTo(-Math.sqrt(3 / 8))
  expect(q1[4].vector[2]).toBeCloseTo(1)
})

test('each GHZ qubit is mixed after the last gate', async () => {
  const { working } = await run(example('ghz.qasm'))
  const third = reduceQubit(working.snapshots[2].amplitudes, 2)
  expect(third.purity).toBeCloseTo(1)
  for (const q of [0, 1, 2])
    expect(reduceQubit(working.snapshots[3].amplitudes, q).entropy).toBeCloseTo(1)
})

test('the identity edit clears both markers and leaves the reference intact', async () => {
  const source = flip.file.source.replace('z q[0];', 'id q[0];')
  const { comparison } = await run({ ...flip, file: { ...flip.file, source } })
  expect(comparison).toMatchObject({ firstStateStep: null, firstProbabilityStep: null })
})

test.each([
  ['bell.qasm', [0, 3]],
  ['ghz.qasm', [0, 7]],
  ['reference.qasm', [0, 3]],
] as const)('inspects %s without a pinned reference', async (name, expected) => {
  const { working, comparison, reference } = await run(example(name))
  expect(reference).toBeNull()
  expect(comparison).toBeNull()
  const { rows } = inspect(working.snapshots.at(-1)!.amplitudes)
  expect(rows.filter((row) => row.probability > 1e-9).map((row) => row.index)).toEqual(expected)
})

test('reversing CX changes both metrics immediately', async () => {
  const { comparison } = await run(example('reversed_cnot.qasm'))
  expect(comparison).toMatchObject({ firstStateStep: 2, firstProbabilityStep: 2 })
})

test('unaligned circuits still give a usable working trace', async () => {
  const result = await run({ ...example('ghz.qasm'), reference: example('bell.qasm').file })
  expect(result.comparisonIssue?.code).toBe('incompatible_traces')
  expect(result.comparison).toBeNull()
  expect(result.working.snapshots).toHaveLength(4)
})

test('an invalid source reports the editable line through the proxy', async () => {
  const source = flip.file.source.replace('z q[0];', 'z q[9];')
  await expect(run({ ...flip, file: { ...flip.file, source } })).rejects.toMatchObject({
    field: 'source',
    line: 7,
  })
})

test('breakpoints jump from a phase change to the first observable probability change', async () => {
  const result = await run(flip)
  const marks = [3, 5]
  const first = startStep(result, marks)
  const second = neighbors(marks, first).next!
  const steps = result.comparison!.steps
  expect(result.working.operations[first - 1].line).toBe(7)
  expect(steps[first].fidelity).toBeCloseTo(0)
  expect(steps[first].probabilityDistance).toBeCloseTo(0)
  expect(steps[second].probabilityDistance).toBeCloseTo(1)
  expect(neighbors(marks, second).previous).toBe(first)
})

test('a new gate and a comment move the same Z breakpoint to its new source line', async () => {
  const original = await run(flip)
  const source = flip.file.source.replace('z q[0];', '// slot added\nid q[0];\nz q[0];')
  const changed = await run({ file: { ...flip.file, source }, reference: null })
  const marks = rebaseBreakpoints([3, 5], original.working, changed.working)
  expect(marks).toEqual([4, 6])
  expect(changed.working.operations[startStep(changed, marks) - 1]).toMatchObject({
    line: 9,
    name: 'z',
  })
})
