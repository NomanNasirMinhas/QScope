import { expect, test } from 'vitest'
import sample from '../../examples/phase_error.qscope.json?raw'
import { examples, type Result } from './trace'
import {
  decodeSession,
  defaultView,
  encodeSession,
  fitView,
  sessionLimit,
  validateReplay,
  type Checkpoint,
} from './sessionFile'

const checkpoint: Checkpoint = {
  session: examples[0],
  step: 3,
  breakpoints: [3, 5],
  view: { ...defaultView, basis: 3, changedOnly: true },
  guide: { id: 'phase', task: 0 },
}
const change = (patch: Record<string, unknown>) =>
  JSON.stringify({ ...JSON.parse(sample), ...patch })

test('the portable demo matches the editable fixtures and survives a round trip', () => {
  expect(decodeSession(sample)).toEqual(checkpoint)
  expect(decodeSession(encodeSession(checkpoint))).toEqual(checkpoint)
})

test('a single run at step zero retains its qubit, with no reference or active guide', () => {
  const saved: Checkpoint = {
    session: examples[2],
    step: 0,
    breakpoints: [],
    guide: null,
    view: { ...defaultView, inspector: 'qubits', qubit: 2 },
  }
  expect(decodeSession(encodeSession(saved))).toEqual(saved)
})

test('files never carry server results or accept stored amplitudes', () => {
  const fake = { ...checkpoint.session, result: { snapshots: ['fake'] } }
  const output = encodeSession({ ...checkpoint, session: fake })
  expect(output).not.toContain('snapshots')
  expect(decodeSession(change({ result: fake.result }))).toEqual(checkpoint)
})

test('normalizes Windows line endings and sorts numeric marks', () => {
  const file = checkpoint.session.file
  const decoded = decodeSession(
    change({
      working: { ...file, source: file.source.replaceAll('\n', '\r\n') },
      breakpoints: [5, 3],
    }),
  )
  expect(decoded).toEqual(checkpoint)
})

test.each([
  ['invalid JSON', '{}['],
  ['wrong file type', change({ format: 'generic' })],
  ['unknown version', change({ version: 99 })],
  ['file size limit', ' '.repeat(sessionLimit + 1)],
  ['UTF-8 source limit', change({ working: { name: 'test.qasm', source: 'π'.repeat(8193) } })],
  ['path as a filename', change({ working: { name: '../bad.qasm', source: 'text' } })],
  ['bad reference', change({ reference: { name: 42 } })],
  ['negative step', change({ step: -1 })],
  ['fractional step', change({ step: 1.5 })],
  ['breakpoint on initial state', change({ breakpoints: [0] })],
  ['duplicate stop', change({ breakpoints: [3, 3] })],
  ['invalid filter', change({ view: { ...defaultView, changedOnly: 'false' } })],
  ['invalid inspector', change({ view: { ...defaultView, inspector: 'chart' } })],
  ['unknown task', change({ guide: { id: 'ghz', task: 9 } })],
])('rejects %s before calling the simulator', (_, text) => {
  expect(() => decodeSession(text)).toThrow()
})

const result: Result = {
  working: {
    numQubits: 1,
    operations: [{ name: 'h', line: 4, params: [], qubits: [0] }],
    snapshots: [],
  },
  reference: null,
  comparison: null,
  comparisonIssue: null,
}
const minimal: Checkpoint = {
  ...checkpoint,
  step: 1,
  breakpoints: [],
  view: defaultView,
  guide: null,
}

test('validates bounds against the new trace and preserves valid settings', () => {
  expect(() => validateReplay(minimal, result)).not.toThrow()
  for (const patch of [
    { step: 2 },
    { breakpoints: [2] },
    { view: { ...defaultView, basis: 2 } },
    { view: { ...defaultView, qubit: 1 } },
    { view: { ...defaultView, showReference: true } },
    { view: { ...defaultView, changedOnly: true } },
  ])
    expect(() => validateReplay({ ...minimal, ...patch }, result)).toThrow()
})
test('regular circuit edits reset only settings that can no longer be displayed', () => {
  const view = { ...defaultView, qubit: 1, basis: 0, showReference: true, changedOnly: true }
  expect(fitView(view, result)).toEqual({ ...defaultView, basis: 0 })
})
