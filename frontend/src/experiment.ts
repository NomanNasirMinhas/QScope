export type Settings = {
  mode: 'ensemble' | 'trajectory'
  channel: 'bit' | 'phase' | 'pauli'
  probability: number
  shots: number
  seed: number
  wire: number | null
}
export const defaults: Settings = {
  mode: 'ensemble',
  channel: 'bit',
  probability: 0,
  shots: 1024,
  seed: 42,
  wire: null,
}
export type Probe = {
  counts: number[]
  probabilities: number[]
  purity: number
  outcome: string
  outcomeProbability: number
  postProbabilities: number[]
  postPurity: number
  errors: string[]
}

export function readSettings(value: unknown): Settings {
  const invalid = new Error('Invalid measurement settings.')
  if (typeof value !== 'object' || value === null || Array.isArray(value)) throw invalid
  const { mode, channel, probability, shots, seed, wire } = value as Record<string, unknown>
  const bounded = (n: unknown, min: number, max: number): n is number =>
    typeof n === 'number' && Number.isInteger(n) && n >= min && n <= max
  if (
    (mode !== 'ensemble' && mode !== 'trajectory') ||
    (channel !== 'bit' && channel !== 'phase' && channel !== 'pauli') ||
    typeof probability !== 'number' ||
    !(probability >= 0 && probability <= 1) ||
    !bounded(shots, 1, 100000) ||
    !bounded(seed, 0, 4294967295) ||
    (wire !== null && !bounded(wire, 0, 5))
  )
    throw invalid
  return { mode, channel, probability, shots, seed, wire }
}

export async function measure(
  source: string,
  settings: Settings,
  signal: AbortSignal,
): Promise<Probe[]> {
  const response = await fetch('/api/experiment', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ source, ...settings }),
    signal,
  })
  if (response.status === 422) throw new Error((await response.json()).error.message)
  if (!response.ok) throw new Error('Measurement service unavailable. Check the QScope API.')
  return response.json()
}

export function distributionDistance(a: number[], b: number[]) {
  return a.reduce((total, p, i) => total + Math.abs(p - b[i]), 0) / 2
}
