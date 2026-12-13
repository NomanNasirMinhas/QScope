import type { Complex, Metrics } from './trace'

const epsilon = 1e-12
const norm = ([r, i]: Complex) => Math.hypot(r, i)
const occupied = (a: Complex) => norm(a) > epsilon
const arg = ([r, i]: Complex) => Math.atan2(i, r)

function align(values: Complex[], shared: number): Complex[] {
  // Multiply by the conjugate of the anchor's unit phasor. A common phase
  // rotation cancels without changing any probability or relative phase.
  const anchor = shared >= 0 ? shared : values.findIndex(occupied)
  const angle = arg(values[anchor])
  const c = Math.cos(angle),
    s = Math.sin(angle)
  return values.map(([r, i]) => [r * c + i * s, i * c - r * s])
}

export function inspect(values: Complex[], original?: Complex[]) {
  const shared = values.findIndex((a, i) => occupied(a) && (!original || occupied(original[i])))
  const working = align(values, shared)
  const reference = original && align(original, shared)
  const rows = working.map((value, index) => {
    const ref = reference?.[index]
    const probability = norm(value) ** 2
    const referenceProbability = ref && norm(ref) ** 2
    const angle = arg(value) - (ref ? arg(ref) : 0)
    const phase =
      shared < 0 || !occupied(value) || (ref && !occupied(ref))
        ? null
        : Math.atan2(Math.sin(angle), Math.cos(angle))
    const changed = !!ref && Math.hypot(ref[0] - value[0], ref[1] - value[1]) > 1e-9
    return { index, value, ref, probability, referenceProbability, phase, changed }
  })
  return { rows, shared }
}

export type BasisRow = ReturnType<typeof inspect>['rows'][number]
export function phaseText(phase: number | null) {
  if (phase === null) return '—'
  if (Math.abs(phase) < 1e-9) return '0'
  if (Math.abs(Math.abs(phase) - Math.PI) < 1e-9) return 'π'
  return (phase / Math.PI).toFixed(3) + 'π'
}

export function explanation(row: BasisRow, metrics: Metrics | undefined, shared: number) {
  if (!metrics) return 'Ideal probabilities before measurement. Qubit 0 is the rightmost bit.'
  if (1 - metrics.fidelity <= 1e-9 && metrics.probabilityDistance <= 1e-9)
    return 'States and probabilities match within tolerance.'
  if (shared < 0) return 'No shared outcome. Each trace uses its own phase reference.'
  if (metrics.probabilityDistance > 1e-9)
    return (
      'Probabilities differ. Total variation distance is ' +
      metrics.probabilityDistance.toFixed(4) +
      '.'
    )
  if (row.phase !== null && Math.abs(row.phase) > 1e-9)
    return 'Phase changed by ' + phaseText(row.phase) + '. Probabilities still match.'
  return 'States differ. Probabilities still match.'
}

export const ket = (index: number, width: number) =>
  '|' + index.toString(2).padStart(width, '0') + '⟩'

function magnitude(value: number) {
  return value !== 0 && value < 0.00005 ? value.toExponential(1) : value.toFixed(4)
}
export function amplitude([r, i]: Complex) {
  const real = Math.abs(r) < epsilon ? 0 : r
  if (Math.abs(i) < epsilon)
    return (real < 0 ? '−' : real > 0 ? '+' : '') + magnitude(Math.abs(real))
  const prefix = real ? (real < 0 ? '−' : '') + magnitude(Math.abs(real)) : ''
  return prefix + (i < 0 ? '−' : '+') + magnitude(Math.abs(i)) + 'i'
}

export function percent(p: number) {
  if (p < 1e-24) return '0%'
  if (p < 0.00005) return '<0.01%'
  return Number((100 * p).toFixed(2)) + '%'
}
