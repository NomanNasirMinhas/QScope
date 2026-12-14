import { examples, type Result, type Session } from './trace'
import { reduceQubit } from './qubit'
import type { ViewSettings } from './sessionFile'

type Attempt = { result: Result; step: number; view: ViewSettings }
type Task = {
  prompt: string
  hint: string
  answer: string
  check: (attempt: Attempt) => boolean
  repair?: boolean
}

// A small rotation can change probabilities above tolerance while its infidelity stays below it.
const repaired = ({ result: { comparison } }: Attempt) =>
  comparison?.firstStateStep === null && comparison.firstProbabilityStep === null

const lessons: { id: string; name: string; file: string; tasks: Task[] }[] = [
  {
    id: 'phase',
    name: 'The hidden phase flip',
    file: 'phase_error.qasm',
    tasks: [
      {
        prompt:
          'Find the first step where the joint states differ and the basis probabilities still match.',
        hint: 'Compare the signs of the |11⟩ amplitudes at the Z gate.',
        check: ({ result, step }) =>
          result.comparison?.firstStateStep === step &&
          result.comparison.steps[step].probabilityDistance < 1e-9,
        answer: 'Z changes the sign of the |11⟩ amplitude. Squaring its magnitude still gives 50%.',
      },
      {
        prompt:
          'Find the first step where a computational-basis measurement can distinguish the runs.',
        hint: 'Inspect both Hadamards after the Z. Watch the probability column.',
        check: ({ result, step }) => result.comparison?.firstProbabilityStep === step,
        answer:
          'The last H makes the two outcomes disjoint. The working circuit now gives 01 or 10.',
      },
      {
        prompt:
          'Repair the phase flip in the editor. Run again so every step matches the reference.',
        hint: 'Replace z q[0]; with id q[0]; to preserve the gate count.',
        check: repaired,
        repair: true,
        answer:
          'Every step matches for the prepared input. That alone cannot prove equivalence for all inputs.',
      },
    ],
  },
  {
    id: 'cx',
    name: 'The reversed control',
    file: 'reversed_cnot.qasm',
    tasks: [
      {
        prompt:
          'Select the first gate that changes both the state and the probabilities relative to the Bell circuit.',
        hint: 'The first operand of cx is the control. Check whether q1 has left |0⟩.',
        check: ({ result, step }) =>
          result.comparison?.firstStateStep === step &&
          result.comparison.firstProbabilityStep === step,
        answer:
          'The control is q1, which is still zero. The working CX does nothing and the reference creates a Bell pair.',
      },
      {
        prompt: 'Correct the CX operands and run the circuit to recover the Bell pair.',
        hint: 'Use cx q[0],q[1]; so the control is the qubit that received H.',
        check: repaired,
        repair: true,
        answer:
          'Both runs now have equal amplitudes on 00 and 11. Each individual qubit is maximally mixed.',
      },
    ],
  },
  {
    id: 'ghz',
    name: 'Three-qubit correlations',
    file: 'ghz.qasm',
    tasks: [
      {
        prompt:
          'Inspect q2 in Qubits. Select the first step where it is entangled with the other wires.',
        hint: 'Click q2 beside its wire and look for the first rise in its entropy chart.',
        check: ({ result, step, view }) =>
          view.inspector === 'qubits' &&
          view.qubit === 2 &&
          result.working.snapshots.findIndex((s) => reduceQubit(s.amplitudes, 2).entangled) ===
            step,
        answer:
          'The second CX links q2 to the pair. Its purity falls to 0.5 and its entropy reaches 1 bit.',
      },
      {
        prompt:
          'At the final step, switch to Statevector. Select the other outcome that shares 50% with |000⟩.',
        hint: 'Select a row in Basis states. The three measured bits must agree.',
        check: ({ result, step, view }) =>
          view.inspector === 'statevector' &&
          view.basis === 7 &&
          step === result.working.operations.length &&
          Math.abs(Math.hypot(...result.working.snapshots[step].amplitudes[7]) ** 2 - 0.5) < 1e-9,
        answer:
          'The register gives 000 or 111 with equal probability. Each bit alone is random, yet all three always agree.',
      },
    ],
  },
]

export const guides = lessons.map((lesson) => ({
  ...lesson,
  session: examples.find((s) => s.file.name === lesson.file)!,
}))
export type Progress = { id: string; task: number }
export function isProgress(value: unknown): value is Progress {
  if (!value || typeof value !== 'object' || !('id' in value) || !('task' in value)) return false
  const guide = guides.find((g) => g.id === value.id)
  return (
    !!guide &&
    typeof value.task === 'number' &&
    Number.isInteger(value.task) &&
    value.task >= 0 &&
    value.task < guide.tasks.length
  )
}

export function checkTask(progress: Progress, session: Session, attempt: Attempt) {
  const guide = guides.find((g) => g.id === progress.id)!
  const task = guide.tasks[progress.task]
  if (
    session.reference?.source !== guide.session.reference?.source ||
    (!task.repair && session.file.source !== guide.session.file.source)
  )
    return {
      passed: false,
      message: 'The original circuit or reference changed. Restart this guide to use its example.',
    }
  const passed = task.check(attempt)
  return { passed, message: passed ? task.answer : task.hint }
}
