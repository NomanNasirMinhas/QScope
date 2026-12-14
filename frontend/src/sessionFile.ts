import { measure, readSettings, type Settings } from './experiment'
import { simulate, type FileData, type Result, type Session } from './trace'
import { isProgress, type Progress } from './guides'

export type ViewSettings = {
  inspector: 'statevector' | 'qubits' | 'measure'
  experiment?: Settings
  qubit: number
  basis: number | null
  changedOnly: boolean
  showReference: boolean
}

export const defaultView: ViewSettings = {
  inspector: 'statevector',
  qubit: 0,
  basis: null,
  changedOnly: false,
  showReference: false,
}

export type Checkpoint = {
  session: Session
  step: number
  breakpoints: number[]
  view: ViewSettings
  guide: Progress | null
}

export const sessionLimit = 256 * 1024
const bytes = (text: string) => new TextEncoder().encode(text).length
const object = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

function integer(value: unknown, field: string, max: number, min = 0): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > max)
    throw new Error(
      'Invalid ' + field + '. Expected a whole number from ' + min + ' to ' + max + '.',
    )
  return value
}

function source(value: unknown): FileData {
  if (
    !object(value) ||
    typeof value.name !== 'string' ||
    !/^[\w-][\w. -]{0,90}\.qasm$/.test(value.name) ||
    typeof value.source !== 'string'
  )
    throw new Error('Each circuit needs a plain .qasm filename and source text.')
  if (bytes(value.source) > 16 * 1024) throw new Error('Each circuit must fit in 16 KiB.')
  // Keep the editor and backend on the same line numbering convention.
  if (/[\u0000\u000b\u000c\u001c-\u001e\u0085\u2028\u2029]/.test(value.source))
    throw new Error('The circuit contains unsupported control characters.')
  return { name: value.name, source: value.source.replace(/\r\n?/g, '\n') }
}

// Whitelist inputs. A run may also contain the entire server response.
export function encodeSession({ session, step, breakpoints, view, guide }: Checkpoint) {
  return (
    JSON.stringify(
      {
        format: 'qscope-session',
        version: view.experiment ? 2 : 1,
        working: source(session.file),
        reference: session.reference ? source(session.reference) : null,
        step,
        breakpoints,
        view,
        guide,
      },
      null,
      2,
    ) + '\n'
  )
}

export function decodeSession(text: string): Checkpoint {
  if (bytes(text) > sessionLimit) throw new Error('Session files must fit in 256 KiB.')
  let value: unknown
  try {
    value = JSON.parse(text.replace(/^\uFEFF/, ''))
  } catch {
    throw new Error('Invalid JSON. Choose a .qscope.json file or paste its complete contents.')
  }
  if (!object(value) || value.format !== 'qscope-session')
    throw new Error('Expected a QScope session file.')
  if (value.version !== 1 && value.version !== 2)
    throw new Error('Unsupported session version. This build reads versions 1 and 2.')
  const session = {
    file: source(value.working),
    reference: value.reference === null ? null : source(value.reference),
  }
  const step = integer(value.step, 'step', 60)
  if (!Array.isArray(value.breakpoints) || value.breakpoints.length > 60)
    throw new Error('Expected a list of up to 60 breakpoints.')
  const breakpoints = value.breakpoints
    .map((k) => integer(k, 'breakpoint', 60, 1))
    .sort((a, b) => a - b)
  if (new Set(breakpoints).size !== breakpoints.length)
    throw new Error('Duplicate breakpoints are not allowed.')
  const v = value.view
  if (
    !object(v) ||
    (v.inspector !== 'statevector' &&
      v.inspector !== 'qubits' &&
      !(value.version === 2 && v.inspector === 'measure')) ||
    typeof v.changedOnly !== 'boolean' ||
    typeof v.showReference !== 'boolean'
  )
    throw new Error('Invalid inspector settings.')
  const view: ViewSettings = {
    inspector: v.inspector,
    qubit: integer(v.qubit, 'qubit', 5),
    basis: v.basis === null ? null : integer(v.basis, 'basis state', 63),
    changedOnly: v.changedOnly,
    showReference: v.showReference,
  }
  if (value.version === 2) view.experiment = readSettings(v.experiment)
  else if (v.experiment !== undefined) throw new Error('Measurement settings require version 2.')
  const guide = value.guide ?? null
  if (guide !== null && !isProgress(guide)) throw new Error('Unknown guide or exercise.')
  return { session, step, breakpoints, view, guide: guide && { id: guide.id, task: guide.task } }
}

// A regular edit can change the register width or make a comparison unavailable.
export function fitView(view: ViewSettings, result: Result): ViewSettings {
  const width = result.working.numQubits
  const settings = view.experiment
  return {
    ...view,
    ...(settings && settings.wire !== null && settings.wire >= width
      ? { experiment: { ...settings, wire: null } }
      : {}),
    qubit: view.qubit < width ? view.qubit : 0,
    basis: view.basis !== null && view.basis < 2 ** width ? view.basis : null,
    changedOnly: !!result.comparison && view.changedOnly,
    showReference: !!result.comparison && view.showReference,
  }
}

export function validateReplay(saved: Checkpoint, result: Result) {
  const last = result.working.operations.length
  if (saved.step > last || saved.breakpoints.some((k) => k > last))
    throw new Error('A saved step or breakpoint lies beyond the circuit’s last gate.')
  const fitted = fitView(saved.view, result)
  if (saved.view.experiment?.wire !== fitted.experiment?.wire)
    throw new Error('The measurement wire is outside this register.')
  if (saved.view.basis !== fitted.basis || saved.view.qubit !== fitted.qubit)
    throw new Error('The saved qubit or basis state is outside this register.')
  if (
    saved.view.changedOnly !== fitted.changedOnly ||
    saved.view.showReference !== fitted.showReference
  )
    throw new Error('The saved comparison settings require an aligned reference.')
}

export async function replay(text: string, signal: AbortSignal) {
  const saved = decodeSession(text)
  const result = await simulate(saved.session, signal)
  signal.throwIfAborted()
  validateReplay(saved, result)
  const settings = saved.view.experiment
  if (settings && saved.view.inspector === 'measure') {
    const data = await measure(saved.session.file.source, settings, signal)
    signal.throwIfAborted()
    result.replayed = { settings, data }
  }
  return { saved, result }
}
