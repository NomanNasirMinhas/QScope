import type { Probe, Settings } from './experiment'
import tour from '../../examples/qubit_tour.qasm?raw'
import bell from '../../examples/bell.qasm?raw'
import ghz from '../../examples/ghz.qasm?raw'
import flip from '../../examples/phase_error.qasm?raw'
import reference from '../../examples/reference.qasm?raw'
import reversed from '../../examples/reversed_cnot.qasm?raw'

export type Complex = [real: number, imaginary: number]
export type Gate = { name: string; line: number; params: number[]; qubits: number[] }
export type Trace = {
  numQubits: number
  operations: Gate[]
  snapshots: { amplitudes: Complex[] }[]
}
export type Problem = { code: string; field: string; message: string; line: number | null }
export type Metrics = { fidelity: number; probabilityDistance: number }
export type Result = {
  replayed?: { settings: Settings; data: Probe[] }
  working: Trace
  reference: Trace | null
  comparison: {
    steps: Metrics[]
    firstStateStep: number | null
    firstProbabilityStep: number | null
  } | null
  comparisonIssue: Problem | null
}

export type FileData = { name: string; source: string }
export type Session = { file: FileData; reference: FileData | null }
function file(name: string, source: string): FileData {
  return { name: name + '.qasm', source: source.trim().replaceAll('\r\n', '\n') }
}
const pinned = file('reference', reference)
const pair = file('bell', bell)
export const qubitTour: Session = { file: file('qubit_tour', tour), reference: null }
export const examples: Session[] = [
  { file: file('phase_error', flip.replace(/\/\/.*/, '// Hidden phase flip')), reference: pinned },
  { file: pair, reference: null },
  { file: file('ghz', ghz), reference: null },
  { file: file('reversed_cnot', reversed), reference: pair },
  { file: pinned, reference: null },
  qubitTour,
]

export async function simulate(session: Session, signal: AbortSignal): Promise<Result> {
  const response = await fetch('/api/trace', {
    method: 'POST',
    signal,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      source: session.file.source,
      reference: session.reference?.source ?? null,
    }),
  })
  if (response.status === 422) throw (await response.json()).error
  if (!response.ok) throw new Error('HTTP ' + response.status)
  return response.json()
}

export function gateName(gate?: Gate): string {
  if (!gate) return 'Initial state'
  const params = gate.params.map((n) => Number(n.toFixed(4))).join(', ')
  return (
    gate.name.toUpperCase() +
    (params ? '(' + params + ')' : '') +
    '   ' +
    gate.qubits.map((q) => 'q' + q).join(' → ')
  )
}
