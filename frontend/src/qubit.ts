import type { Complex } from './trace'

export type Vector = [x: number, y: number, z: number]
type Matrix = [[Complex, Complex], [Complex, Complex]]
const tolerance = 1e-9
const entropyTerm = (p: number) => (p > 0 ? -p * Math.log2(p) : 0)

// Our simulator always returns a pure global state in Qiskit's little-endian order.
// Group amplitudes by the OTHER bits, and accumulate each two-entry outer product.
export function reduceQubit(amplitudes: readonly Complex[], qubit: number) {
  const n = Math.log2(amplitudes.length)
  if (!Number.isInteger(n) || !Number.isInteger(qubit) || qubit < 0 || qubit >= n)
    throw new RangeError('Invalid qubit or statevector width')

  const mask = 1 << qubit
  let p0 = 0,
    p1 = 0,
    re = 0,
    im = 0
  for (let i = 0; i < amplitudes.length; i++) {
    if (i & mask) continue
    const [a, b] = amplitudes[i]
    const [c, d] = amplitudes[i | mask]
    p0 += a * a + b * b
    p1 += c * c + d * d
    // rho[0,1] = sum(alpha * conjugate(beta))
    re += a * c + b * d
    im += b * c - a * d
  }

  // Remove accumulation error before computing the spectrum at the poles.
  const trace = p0 + p1
  if (!(trace > 0) || !Number.isFinite(trace)) throw new RangeError('Invalid state norm')
  p0 /= trace
  p1 /= trace
  re /= trace
  im /= trace
  const matrix: Matrix = [
    [
      [p0, 0],
      [re, im],
    ],
    [
      [re, -im],
      [p1, 0],
    ],
  ]
  const vector: Vector = [2 * re, -2 * im, p0 - p1]
  const radius = Math.min(1, Math.hypot(...vector))
  const purity = (1 + radius ** 2) / 2
  const low = (1 - radius) / 2
  const entropy = entropyTerm(low) + entropyTerm(1 - low)
  return {
    matrix,
    vector,
    radius,
    purity,
    entropy,
    entangled: 1 - purity > tolerance,
    maximallyMixed: radius < tolerance,
  }
}

export type LocalState = ReturnType<typeof reduceQubit>

// For two qubits' density matrices the trace distance is half the Bloch separation.
export function localDistance(a: Vector, b: Vector) {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) / 2
}
