import { expect, test } from 'vitest'
import { defaults, distributionDistance } from './experiment'
import {
  decodeSession,
  encodeSession,
  fitView,
  validateReplay,
  defaultView,
  type Checkpoint,
} from './sessionFile'
import { names, parseProgram, printProgram, editProgram, instruction } from './gateProgram'
import { examples, type Result, type Trace } from './trace'

const session = examples[1]
const trace: Trace = {
  numQubits: 2,
  operations: [
    { line: 5, name: 'h', qubits: [0], params: [] },
    { line: 6, name: 'cx', qubits: [0, 1], params: [] },
  ],
  snapshots: [],
}
const cp: Checkpoint = {
  session,
  step: 2,
  guide: null,
  breakpoints: [1],
  view: {
    ...defaultView,
    inspector: 'measure',
    experiment: { ...defaults, wire: 1, probability: 0.3 },
  },
}
test('new sessions include reproducible settings and still read classic files', () => {
  const text = encodeSession(cp)
  expect(JSON.parse(text).version).toBe(2)
  expect(decodeSession(text)).toEqual(cp)
  expect(JSON.parse(encodeSession({ ...cp, view: defaultView })).version).toBe(1)
})
test.each([
  { shots: 0 },
  { seed: 1.1 },
  { channel: 'other' },
  { mode: 'device' },
  { probability: 1.1 },
  { wire: 6 },
  { seed: -1 },
])('invalid experiment %o is rejected', (patch) => {
  const o = JSON.parse(encodeSession(cp))
  Object.assign(o.view.experiment, patch)
  expect(() => decodeSession(JSON.stringify(o))).toThrow('measurement settings')
})
test('invalid wire fails import and falls back to all on a normal edit', () => {
  const result: Result = {
    working: { ...trace, numQubits: 1 },
    reference: null,
    comparison: null,
    comparisonIssue: null,
  }
  expect(() => validateReplay(cp, result)).toThrow('measurement wire')
  expect(fitView(cp.view, result).experiment?.wire).toBeNull()
})
test('distribution distance compares noise to the ideal run', () => {
  expect(distributionDistance([0.5, 0, 0, 0.5], [0.41, 0.09, 0.09, 0.41])).toBeCloseTo(0.18)
})
const header = 'OPENQASM 2.0;\ninclude "qelib1.inc";\nqreg q[2];'
const source = header + '\n// Prepare\n  h q[0]; // keep\ncx q[0],q[1];\n'
const program = parseProgram(source, trace)
test('build, reorder, replace, and remove preserve headers, comments and undo inputs', () => {
  const first = editProgram(program, 0, { kind: 'insert', code: 'z q[1];' })
  const second = editProgram(first, 1, { kind: 'move', from: 0 })
  const third = editProgram(second, 0, { kind: 'replace', code: 't q[1];' })
  expect(printProgram(third)).toBe(source.replace('h q[0]; // keep', 't q[1]; // keep\nz q[1];'))
  expect(printProgram(editProgram(third, 1, { kind: 'remove' }))).toBe(
    source.replace('h q[0];', 't q[1];'),
  )
  expect(printProgram(program)).toBe(source)
})
test('an empty circuit starts after the declarations, supports deletion back to zero', () => {
  const blank = parseProgram(header, { ...trace, operations: [] })
  const added = editProgram(blank, 0, { kind: 'insert', code: 'h q[1];' })
  expect(printProgram(added)).toBe(header + '\nh q[1];')
  expect(printProgram(editProgram(added, 0, { kind: 'remove' }))).toBe(header)
})
test('all allowed operations generate a single bounded instruction', () => {
  for (const name of names) expect(instruction(name, 0, 1, 'pi/2', 2)).toMatch(/^[^;\n]+;$/)
  expect(() => instruction('rx', 0, 0, '1); x q[0];', 2)).toThrow()
  expect(() => instruction('cx', 0, 0, '', 2)).toThrow()
  expect(() => instruction('cx', 0, 2, '', 2)).toThrow()
  expect(() =>
    editProgram({ ...program, rows: Array(60).fill(program.rows[0]) }, 0, {
      kind: 'insert',
      code: 'h q[0];',
    }),
  ).toThrow('60')
})
