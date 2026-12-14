import type { Gate, Trace, Result } from './trace'

// Sorted, one-based positions in the successful working trace. Snapshot zero has no gate.
export function toggleBreakpoint(stops: number[], step: number, count: number) {
  if (!Number.isInteger(step) || step < 1 || step > count) return stops
  return stops.includes(step)
    ? stops.filter((k) => k !== step)
    : [...stops, step].sort((a, b) => a - b)
}

export function neighbors(stops: number[], step: number) {
  return {
    previous: stops.findLast((k) => k < step),
    next: stops.find((k) => k > step),
  }
}

function signature(gate: Gate) {
  return JSON.stringify([gate.name, gate.qubits, gate.params])
}

// For a pure insertion or deletion, match the shorter circuit from both ends.
// A gate is safe to carry over only when both alignments put it in the same slot.
function align(shorter: string[], longer: string[], direction: 1 | -1) {
  const indices: number[] = []
  let j = direction === 1 ? 0 : longer.length - 1
  for (let k = 0; k < shorter.length; k++) {
    const i = direction === 1 ? k : shorter.length - k - 1
    while (j >= 0 && j < longer.length && shorter[i] !== longer[j]) j += direction
    if (j < 0 || j >= longer.length) return null
    indices[i] = j
    j += direction
  }
  return indices
}

export function rebaseBreakpoints(stops: number[], before: Trace, after: Trace): number[] {
  if (!stops.length || before.numQubits !== after.numQubits) return []
  // Same-length edits preserve slots, just like the two-run comparator.
  if (before.operations.length === after.operations.length) return stops
  const growth = after.operations.length > before.operations.length
  const shorter = (growth ? before : after).operations.map(signature)
  const longer = (growth ? after : before).operations.map(signature)
  const left = align(shorter, longer, 1)
  const right = align(shorter, longer, -1)
  if (!left || !right) return []
  const kept: number[] = []
  left.forEach((j, i) => {
    if (j !== right[i]) return
    const from = growth ? i : j
    if (stops.includes(from + 1)) kept.push((growth ? j : i) + 1)
  })
  return kept
}

export function startStep(
  result: Pick<Result, 'working' | 'comparison'>,
  stops: number[],
  position?: number,
) {
  const end = result.working.operations.length
  return Math.min(position ?? stops[0] ?? result.comparison?.firstStateStep ?? end, end)
}
