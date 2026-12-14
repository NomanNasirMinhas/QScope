# QScope · MVP build plan

This is the original plan. See [release checks](release-checks.md) for implementation status, measurements and the pending participant pilot. The [experiment guide](experiments.md) covers the later measurement and integration work.

**Proposed release 0.1 · A browser debugger for small, ideal quantum circuits**

**User story** — I changed a circuit and the output surprised me. I want to find the first gate where the simulated state differs from a trusted version, understand what changed, and verify my fix.

**Design bet** — Show two different moments on a single timeline. When did the state first change? When could a computational-basis measurement first reveal it? That gap makes relative phase and interference useful debugging evidence.

**Assumptions** — One developer, 8–12 hours per week, comfortable with basic circuits, willing to use Python and TypeScript. Target a local desktop browser first. All estimates are planning ranges. No quantum hardware, paid services, account system, or persistent database is needed.

## 1. The first minute

Open directly into **The invisible phase flip**. Load a trusted reference and an editable working copy. Both start in |00⟩. Each column below is one instruction, even when gates could run in parallel.

| Step | Reference | Working copy | What to inspect |
|---|---|---|---|
| 0 | Initial state | Initial state | Both give 00 with certainty. |
| 1 | H on q0 | H on q0 | 00 and 01 are equally likely. |
| 2 | CX from q0 to q1 | Same | The Bell state has equal amplitudes on 00 and 11. |
| 3 | Identity on q0 | Z on q0 | The 11 amplitude changes sign. Both probability distributions still match. |
| 4 | H on q0 | Same | All four probabilities are 25% in each run. The signs still differ. |
| 5 | H on q1 | Same | The reference gives 00 or 11. The working copy gives 01 or 10. |

1. Start at the final step and show the two distributions above the source editor.
2. Select **First state difference** to jump to step 3. Highlight the Z gate, its source line, and the 11 amplitude.
3. Select **First probability difference** to jump to step 5. Explain that the last two H gates change the measurement basis.
4. Replace Z with identity in the working source. Run again. Both markers clear and both distributions match.
5. Let the user load their own circuit, pin it as the reference, make an edit, and repeat.

**Success target** — Four of five people familiar with basic gates can locate the Z, explain why the first probability comparison misses it, and verify a fix in under three minutes without coaching. This is a proposed usability test, not a measured result.

## 2. Feature decisions

| Priority | Feature | Acceptance condition |
|---|---|---|
| Release | Guided examples | Phase flip, reversed CX, and three-qubit GHZ examples work without setup. Each includes one question and a known answer. |
| Release | Paste and edit source | A restricted OpenQASM 2 program runs. Unsupported input names the problem, shows the source line when known, and preserves the edit. |
| Release | Circuit timeline | Each operation has one clickable column. Step 0 is the input. Step k is the state immediately after operation k. |
| Release | Navigation | Back, Next, Start, End, direct gate selection and arrow keys update the same cursor. No new simulation request while stepping. |
| Release | State inspector | Each row shows the bitstring, exact simulated probability to display precision, complex amplitude and relative phase. Small values remain inspectable. |
| Release | Pin and compare | The pinned run stays unchanged on edits. Equal-width, equal-length traces compare by step index. Show both first-difference markers independently. |
| Release | Recovery | Editing marks old results as stale. A failed run leaves the last good trace labeled. A successful rerun removes stale indicators. |
| Next | Breakpoints | Mark gates and jump to the next marked step. Add only after normal navigation is stable. |
| Next | Single-qubit inspector | Show the reduced density matrix, Bloch vector and purity of one selected qubit. A mixed marginal should appear inside the sphere. |
| Next | Shareable reproduction | Download a versioned data file containing both sources, selected step and settings. Recompute results when opening it. |
| Later | Noise and measurement | Design separate modes for ensembles and sampled trajectories. Specify what replay means before adding these. |
| Later | Full editor and integrations | Drag-and-drop gates, Python SDK, notebooks, hardware jobs and IDE plugins can ship independently. |

### Deliberate limits

- Support 1–6 qubits and up to 60 gates initially. This keeps the state table at 64 rows or fewer and the trace at 61 snapshots or fewer. Raise the limits after profiling.
- Start every run in the all-zero state. Users can prepare other inputs with gates.
- Use ideal pure-state evolution only. Display exact pre-measurement probabilities, with rounding only in the UI. No finite-shot counts or physical device claims.
- Allow one register named q. Require the standard OpenQASM 2 header and qelib1.inc. Support one indexed instruction per line and comments. No register broadcasts.
- Initial gate list — id, h, x, y, z, s, t, rx, ry, rz, cx, cz, swap. Accept finite decimal angles or simple multiples of pi such as pi/2 and -3*pi/4. Verify the full list against the pinned parser in week 1.
- Reject measurements, resets, classical control, barriers, extra includes, user-defined gates, unbound parameters and arbitrary Python. For a measurement line, suggest removing it and viewing the pre-measurement distribution.
- For mismatched gate counts, keep single-run inspection available and suggest adding explicit identity gates for alignment. For different widths, ask the user to select matching registers. Never silently pad or reorder operations.

## 3. Screen and interactions

**Top bar** — Example picker, Run, Pin as reference, Clear reference. Show the current mode and a small “Ideal simulation” label.

**Timeline** — Put q0 at the top. Draw gates and connecting wires with SVG. The highlighted gate is the last one applied. Add text-labeled jump controls for first state and probability differences. The active step is distinct from both markers. When the circuit is long, scroll the selected operation into view.

**Inspector** — Keep bitstrings aligned across the two traces. Show original and working values side by side. Sort by basis index by default. Offer “Changed rows only” if time permits. Give zero amplitudes an undefined phase marker. At narrow widths, stack the source under the inspector.

**Editor** — Start with a labeled monospace text area, a line indicator, and a visible error region. Navigating the timeline can select the corresponding line on demand. Avoid moving keyboard focus during normal stepping.

**Interaction rules** — Left and right arrows step only outside editable controls. Home and End jump to the boundaries. Disable unavailable actions. Pair color with signs, text and focus outlines. Announce step changes to screen readers. Preserve the reference when editing the working copy. Confirm replacement only when it would discard a distinct pinned run.

## 4. Engineering design

Use **Python + Qiskit + FastAPI** for parsing and simulation and **React + TypeScript + Vite** for the browser. Use SVG for wires and ordinary HTML for the table. A local server can serve the built frontend and the API from one origin. Keep quantum logic independent of HTTP so a future Python package can reuse it.

| Component | Responsibility | Tests |
|---|---|---|
| input | Validate the restricted grammar and limits before handing source to the Qiskit parser. Retain source line numbers. | Valid fixtures, invalid angles, unsupported statements, huge declarations |
| trace | Start at zero, apply one instruction at a time with Statevector.evolve, and save independent arrays. | Analytic states, norm preservation, full-circuit agreement |
| compare | Compute fidelity, probability distance and the two earliest differing indices. | Global phase, relative phase, aligned edits, later reconvergence |
| API | Validate requests, return typed data and structured errors. No stored sessions. | Contract tests, limits and consistent status codes |
| browser | Store source, reference, latest successful trace, cursor and error state. Render derived views. | Cursor bounds, stale responses, keyboard behavior, example walkthrough |

### Minimal API

One endpoint, **POST /api/trace**, accepts a working source string and an optional reference source. Recompute both small traces on Run. Keep navigation entirely in browser memory. No WebSocket or server session is needed.

~~~json
{
  "source": "OPENQASM 2.0;\ninclude \"qelib1.inc\";\nqreg q[1];\nh q[0];",
  "reference": null
}
~~~

- A successful response contains working and optional reference traces, plus an optional comparison. A trace includes qubit count, ordered operations with source lines and operands, and snapshots indexed 0 through gate count.
- Serialize each complex amplitude as [real, imaginary]. Derive display probabilities from these numbers. The server returns per-step fidelity and probability distance, and nullable firstStateStep and firstProbabilityStep. Distinguish “no difference” from “cannot compare.”
- For invalid input return HTTP 422 with a stable error code, field, optional line number and actionable message. Enforce a 16 KiB limit per source and check the register size before allocating state. Use an empty include search path and allow only the built-in standard definitions. Avoid evaluating user expressions in Python.
- Use a request number or cancellation to prevent an older response from overwriting a newer edit. Pin the exact successfully simulated source. Do not pin an edited draft.

### Comparison rules

For normalized states a and b at a shared step, calculate the following at full precision.

~~~text
Fidelity                 F = |sum(conj(a[i]) * b[i])|²
Probability distance     D = 0.5 * sum(abs(|a[i]|² - |b[i]|²))
First state difference   earliest step with 1 - F > 1e-9
First probability change earliest step with D > 1e-9
~~~

- F ignores a physically irrelevant global phase. D is total variation distance in the computational basis. Use an explicit, tested tolerance and clamp tiny floating-point overshoots for display.
- For display, use the first shared amplitude with magnitude above 1e-12 as a common phase reference. Rotate each vector so that component is real and positive. If supports are disjoint, label separate anchors and disable phase deltas. Retain raw values for inspection.
- Label the reference bitstring. When an amplitude is zero, show a dash for phase. Wrap angle differences onto the shortest arc. Keep basis labels in Qiskit order, with q0 on the right.
- A difference describes one prepared input at one step. It does not prove a bug or establish equivalence on every input. Two implementations can differ internally and still finish in the same state. Keep the first-divergence marker in that case.

## 5. Build sequence

The estimates below total **46–60 hours**, about six weeks at ten hours per week. If the stack is unfamiliar, reserve extra learning time. Finish each milestone with a runnable demonstration.

| Week | Budget | Tasks in order | Exit test |
|---|---|---|---|
| 1 · Math first | 7–9 h | Create the Python package and tests. Encode the two Bell circuits. Implement snapshots and comparison. Verify gate support. | A command-line run reports state step 3 and probability step 5. |
| 2 · First screen | 8–10 h | Add a typed trace endpoint, a React view, and the initial fixture. Render the current step and both sets of amplitudes. | Back and Next reproduce every snapshot without network traffic. |
| 3 · Bring your circuit | 8–11 h | Add restricted parsing, source mapping, editor, validation and three examples. Draw the clickable gate timeline. | Paste a three-qubit circuit and jump from a gate to its result. An invalid line produces a useful message. |
| 4 · Compare revisions | 9–12 h | Add pinning, reruns, both jump controls, phase anchors and mismatch handling. | A user introduces a Z error, finds it, fixes it, and sees both markers clear. |
| 5 · Reliability | 8–10 h | Add regression fixtures, API and browser tests, keyboard support, responsive layout and profiling. Run a small usability test. | All correctness tests pass. Record actual timings and usability observations. |
| 6 · Portfolio release | 6–8 h | Address observed issues. Write setup instructions and a short engineering note. Capture a 60–90 second walkthrough. Tag v0.1. | A fresh checkout runs using the README. The demo and test suite reproduce the same result. |

**If time runs short** — Keep both comparison markers and the source editor. Simplify circuit drawing to a numbered operation list, drop optional filters, and ship two examples. Cut visual polish before correctness tests.

## 6. Acceptance and regression tests

| Case | Expected result |
|---|---|
| X on q0 of two qubits | Only 01 has probability 1. |
| Two H gates on one qubit | The final state returns to zero up to numerical tolerance. |
| Bell pair | 00 and 11 each have probability 0.5. |
| Hidden Z versus identity | At step 3, F = 0 and D = 0. At step 4, D = 0. At step 5, D = 1. |
| Global phase | RZ(pi) on zero versus identity gives F = 1 and D = 0 within tolerance. No marker. |
| A harmless edit | Z on zero versus identity shows no difference for this input. Avoid claiming equivalent circuits. |
| Reconvergence | X followed by X versus two identities differs at step 1 and matches at step 2. |
| Relative phase only | Stop the phase example at step 3. No probability marker appears. |
| Reversed CX | After H on q0, reversing control and target changes the distribution at step 2. |
| GHZ | H on q0, CX 0→1, CX 1→2 produces only 000 and 111 with equal probability. |
| Generated small circuits | Use fixed seeds. Every snapshot has unit norm. Final states match whole-circuit evolution up to global phase. |
| Bounds and recovery | Reject seven qubits, 61 gates, extra includes and unsupported operators. Keep valid source recoverable. |
| Trace immutability | Forward, back and forward again reproduce identical data. Editing the draft leaves the reference unchanged. |

**Performance targets to measure** — At the 6-qubit, 60-gate limit on a named development laptop, aim for under 1 second for a warm local run and under 100 ms for a step change at the 95th percentile. Record machine, versions, fixture, sample size and cold-start time separately.

## 7. First coding session

Use the following working fixture. For the reference, replace the Z instruction with `id q[0];`.

~~~qasm
OPENQASM 2.0;
include "qelib1.inc";
qreg q[2];
h q[0];
cx q[0],q[1];
z q[0];
h q[0];
h q[1];
~~~

- [ ] Create a repository with engine, web, examples and tests directories. Pin working dependency versions.
- [ ] Write the hidden-phase test first. Assert six snapshots including the initial state.
- [ ] Implement trace and compare as pure functions. Print step, fidelity and probability distance.
- [ ] Add the global-phase and qubit-order tests before starting the UI.
- [ ] Save a passing trace fixture for frontend development.

## 8. Portfolio story and next decision

**Demo title** — “The quantum bug that passed my probability test.”

Show the wrong output, jump back to the sign flip, explain the unchanged probabilities, fix one line and rerun. Publish the two fixtures, the analytic expectations, test results and a short note on why raw vector equality can mislead. Report limitations as prominently as performance.

After the pilot, prioritize the next feature based on where users struggled. Add a Bloch-vector inspector if single-qubit interpretation was difficult, breakpoints if navigation was slow, or saved reproductions if users wanted to share bugs.

### Technical references

- [MQT Debugger](https://github.com/munich-quantum-toolkit/debugger) covers instruction-level debugging and assertions. Use it as a point of comparison for the proposed workflow.
- [Qiskit Statevector](https://quantum.cloud.ibm.com/docs/en/api/qiskit/qiskit.quantum_info.Statevector) documents evolution and probability methods.
- [Qiskit OpenQASM 2](https://quantum.cloud.ibm.com/docs/en/api/qiskit/qasm2) documents parsing and include paths.
- [Qiskit bit ordering](https://quantum.cloud.ibm.com/docs/en/qiskit/bit-ordering) explains the difference between diagram position and bitstring order.
- [MQT QCEC](https://github.com/munich-quantum-toolkit/qcec) provides a path toward checking whole-circuit equivalence in a later release.
