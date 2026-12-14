import type { Trace } from './trace'

export const names = [
  'id',
  'h',
  'x',
  'y',
  'z',
  's',
  't',
  'rx',
  'ry',
  'rz',
  'cx',
  'cz',
  'swap',
] as const
export type Name = (typeof names)[number]
export const pair = (name: Name) => ['cx', 'cz', 'swap'].includes(name)
export const rotation = (name: Name) => ['rx', 'ry', 'rz'].includes(name)
const angle =
  /^-?\s*(?:(?:0|[1-9]\d{0,15})(?:\.\d{1,16})?|(?:(?:0|[1-9]\d{0,15})(?:\.\d{1,16})?\s*\*\s*)?pi(?:\s*\/\s*[1-9]\d{0,15})?)$/

export function instruction(name: Name, a: number, b: number, theta: string, width: number) {
  if (!names.includes(name)) throw new Error('Choose a supported gate.')
  if ([a, ...(pair(name) ? [b] : [])].some((q) => !Number.isInteger(q) || q < 0 || q >= width))
    throw new Error('Choose a wire in this register.')
  if (pair(name) && a === b) throw new Error('Choose two different wires.')
  if (rotation(name) && !angle.test(theta.trim()))
    throw new Error('Use an angle such as pi/2, -3*pi/4 or 0.5.')
  return (
    name +
    (rotation(name) ? '(' + theta.trim() + ')' : '') +
    ' q[' +
    a +
    ']' +
    (pair(name) ? ',q[' + b + ']' : '') +
    ';'
  )
}

// Keep declarations, spacing and standalone comments in their original slots.
type Row = { prefix: string[]; line: string }
export type Program = { rows: Row[]; tail: string[] }
export function parseProgram(source: string, trace: Trace): Program {
  const lines = source.split('\n')
  const indices = new Set(trace.operations.map((g) => g.line - 1))
  const rows: Row[] = []
  let prefix: string[] = []
  lines.forEach((line, i) => {
    if (indices.has(i)) {
      rows.push({ prefix, line })
      prefix = []
    } else prefix.push(line)
  })
  return { rows, tail: prefix }
}
export function printProgram({ rows, tail }: Program) {
  return [...rows.flatMap((row) => [...row.prefix, row.line]), ...tail].join('\n')
}

type Edit =
  { kind: 'insert' | 'replace'; code: string } | { kind: 'remove' } | { kind: 'move'; from: number }
export function editProgram(program: Program, index: number, action: Edit): Program {
  const rows = program.rows.map((row) => ({ ...row }))
  let tail = program.tail
  if (action.kind === 'insert') {
    if (rows.length === 60) throw new Error('The circuit already has 60 gates.')
    // Put the first new gate after the header even in a program with no gates.
    if (!rows.length) {
      const end = tail.findIndex((line) => /^\s*qreg\b/.test(line)) + 1
      rows.push({ prefix: tail.slice(0, end), line: action.code })
      tail = tail.slice(end)
    } else if (index === 0) {
      const first = rows[0]
      rows.unshift({ prefix: first.prefix, line: action.code })
      first.prefix = []
    } else rows.splice(index, 0, { prefix: [], line: action.code })
  } else if (action.kind === 'replace') {
    rows[index].line = rows[index].line.replace(/^(\s*)[^;]*;/, '$1' + action.code)
  } else if (action.kind === 'move') {
    const lines = rows.map((r) => r.line)
    const [moved] = lines.splice(action.from, 1)
    lines.splice(index, 0, moved)
    rows.forEach((r, i) => {
      r.line = lines[i]
    })
  } else {
    const [removed] = rows.splice(index, 1)
    const comment = removed.line.match(/\/\/.*/)?.[0]
    const keep = comment ? [...removed.prefix, comment] : removed.prefix
    if (index < rows.length) rows[index].prefix = [...keep, ...rows[index].prefix]
    else tail = [...keep, ...tail]
  }
  return { rows, tail }
}
