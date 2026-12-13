import { afterAll, beforeAll, expect, test, vi } from 'vitest'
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
