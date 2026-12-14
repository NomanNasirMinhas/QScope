# QScope · From a line of OpenQASM to a React trace

**A guided debugging session** · React 19, TypeScript, CodeMirror 6, Vite and FastAPI

[Open the local workspace](http://127.0.0.1:5173/) · [Explore the live API](http://127.0.0.1:8000/docs)

## Find a bug a probability check would miss

Open `phase_error.qasm` from **Examples**. QScope pins `reference.qasm` automatically. The left pane holds the editable program and the history of applied gates. On the right, each numbered column corresponds to one operation. The selected column, source line and history row all describe the same point in the simulation.

| Try this | What to look for |
| --- | --- |
| Select step 2, the controlled X | Both circuits prepare a Bell pair. Only `\|00⟩` and `\|11⟩` have nonzero amplitudes. |
| Select step 3 and choose `\|11⟩` | The reference applies identity. The working circuit applies Z on line 7. The amplitude changes from +0.7071 to −0.7071. Both probabilities remain 50%. |
| Turn on **Changed only** | Only `\|11⟩` remains. Return to step 2 to see the empty result when no amplitudes have changed. |
| Advance to step 4 | All four outcomes have probability 25% in both runs. Their relative signs still differ. |
| Select step 5 | The reference gives 00 or 11. The working circuit gives 01 or 10. Each outcome in its own pair has probability 50%. |
| Replace `z q[0];` on line 7 with `id q[0];` and choose **Run** | Both markers disappear. Turn off the filter to see all rows. |

The identity gate keeps the two circuits aligned. Deleting the line changes the number of operations. QScope then explains the mismatch and keeps the working trace available for inspection.

## Why the two markers are different

At step 3 the ideal states are

~~~text
reference    (|00⟩ + |11⟩) / √2
working      (|00⟩ − |11⟩) / √2
~~~

For an amplitude `a = r + i·s`, the probability of its basis state is `|a|² = r² + s²`. Squaring hides the sign. The inner product between the two states is `1/2 − 1/2 = 0`. Their fidelity, the squared magnitude of that inner product, is zero even though the two probability distributions agree.

The two final Hadamards make the sign observable through interference. For example, the contributions to `|00⟩` add in the reference and cancel in the working circuit. At step 5 the two distributions have no shared outcomes.

| Step | Fidelity F | Probability distance D | What the server marks |
| --- | ---: | ---: | --- |
| 2 | 1 | 0 | The states match |
| 3 | 0 | 0 | First state change |
| 4 | 0 | 0 | No new marker |
| 5 | 0 | 1 | First probability change |

The Python comparator finds the first step with `1 − F > 10⁻⁹` and the first with `D > 10⁻⁹`. Here `D = ½ Σ |pᵢ − qᵢ|` is total variation distance in the computational basis. A match on this input says nothing conclusive about every other possible input.

## Follow the code

Paths below start at `frontend/src` unless indicated otherwise.

### 1. The editor reports a draft

`main.tsx` mounts React and imports the bundled fonts and `styles.css`. `App.tsx` initializes the draft from the first example. `trace.ts` loads the project’s six QASM fixtures as text through Vite. The introductory example uses a shorter comment to fit the editor while retaining the same line numbers.

`SourceEditor.tsx` wraps CodeMirror. Its editor instance handles text selection, undo, line numbers and token colors. A document change sends the new source to React. A separate CodeMirror state effect updates the highlighted line when the selected gate changes. Only loading another file recreates the editor. Stepping leaves the undo history and caret intact.

The token matcher provides coloring. The Python parser decides whether a program is valid. This keeps the browser and the command-line debugger on the same OpenQASM subset.

### 2. Run takes a snapshot of the inputs

`App.tsx` stores three pieces of state that answer different questions.

| Value | Question |
| --- | --- |
| `draft` | What program and optional reference are in the workspace now? |
| `run` | Which exact source strings produced the last successful result? |
| `step` | Which snapshot of that result is selected? |

The pin captures the last successful file. Editing creates a new draft and leaves that reference alone. The old results stay labeled while the draft differs. `execute` cancels the previous request using an `AbortController`. A late response checks the signal before updating React state. This protects the UI when the user edits or reruns while a request is in flight.

### 3. The TypeScript client talks to FastAPI

`simulate` in `trace.ts` sends the two source strings. Here is the request from the client.

~~~ts
const response = await fetch('/api/trace', {
  method: 'POST',
  signal,
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    source: session.file.source,
    reference: session.reference?.source ?? null,
  }),
})
~~~

`frontend/vite.config.mjs` proxies `/api` from port 5173 to the local service on port 8000. The browser uses one origin. `backend/qscope/api/routes.py` calls the engine, optionally compares the traces and returns JSON. A complex number travels as a two-element array, `[real, imaginary]`.

- A successful aligned response contains `working`, `reference` and `comparison`. The comparison has a metric pair per step and the two first-difference indices.
- A valid circuit with an incompatible reference returns `comparisonIssue`. The inspector falls back to the working state.
- Invalid input returns HTTP 422 with a field, message and line when known. Try `z q[9];` on line 7 in the two-qubit file. The error points to that line, and the previous valid trace remains labeled. Undo the edit and rerun.
- If the service is unreachable, check [API health through Vite](http://127.0.0.1:5173/api/health), then retry the run.

### 4. A click changes one number

On a successful run, `App.tsx` uses `startStep` in `breakpoints.ts` to select the first marked gate. Without marks it selects the first different state or falls back to the last gate. Pinning or clearing the reference preserves the current position. The [breakpoint walkthrough](breakpoints.md) explains how marks move after edits.

~~~ts
const end = result.working.operations.length
return Math.min(position ?? stops[0] ?? result.comparison?.firstStateStep ?? end, end)
~~~

The initial state occupies index 0. Five gates produce six snapshots. At step 3, the gate lives at `operations[2]` and the resulting state lives at `snapshots[3]`. The source line comes from the gate’s `line` field. Comments and blank lines therefore do not break the mapping.

`Circuit.tsx` and the history buttons both call `move`. React passes the same step to the inspector and uses the active gate for the editor highlight. Moving backward simply reads an earlier snapshot. No network round trip or inverse gate is required.

The circuit background and wires are drawn on a canvas that follows panel size and device pixel ratio. The gates are labeled HTML buttons over that canvas. Each can receive keyboard focus. The selected column and history item use `aria-current`, and the step counter announces changes.

### 5. The inspector makes phase meaningful

`Inspector.tsx` passes the selected amplitudes to `inspect` in `analysis.ts`. It uses the returned rows for the signed bars, the basis table and the changed-only filter. Qubit 0 is the top wire and the rightmost bit in a basis label.

The vectors `ψ` and `eⁱᶿψ` represent the same physical state. To avoid highlighting a global rotation, the inspector finds the first basis component with magnitude greater than 10⁻¹² in both traces. It rotates each vector until its own amplitude at that shared index is real and positive. The server’s arrays remain unchanged.

~~~ts
const angle = arg(values[anchor])
const c = Math.cos(angle),
  s = Math.sin(angle)
return values.map(([r, i]) => [r * c + i * s, i * c - r * s])
~~~

This is multiplication by `cos θ − i sin θ`. For the phase-flip example the shared anchor is `|00⟩`. The sign change on `|11⟩` survives the rotation. The inspector wraps phase differences with `atan2(sin Δ, cos Δ)` so the result follows the shortest arc.

A zero amplitude has no defined phase. A dash also appears if there is no shared occupied component, as at step 5. In that case the inspector uses separate anchors. A changed row means its aligned amplitudes differ by more than 10⁻⁹ in the complex plane. The timeline markers use the server’s whole-state metrics. The filter can therefore react differently from the markers for very small edits.

### 6. Read the layout as debugging evidence

Cobalt identifies the active step and reference values. Orange flags a changed working value, supported by signs, labels and bar direction. Bars for complex amplitudes separate real and imaginary parts. The probability bar shows the working value. When the distributions differ, the adjacent text reads from reference to working.

The CSS grid keeps the editor and history together on desktop. On tablets they sit above the circuit. Phones use a vertical layout. The editor, history and circuit scroll inside their panels so selecting a gate does not drag the whole page down.

## Two experiments to try

1. Replace the Z with `s q[0];`. At step 3, `|11⟩` has amplitude `+0.7071i` and relative phase shift `0.500π`. Its probability is still 50%. Compare the real and imaginary bars.
2. Open `bell.qasm` and choose **Pin as reference**. Reverse the operands in the controlled X to `cx q[1],q[0];`. Run again. At step 2, q1 is still zero when used as the control. The operation leaves the state unchanged from step 1, and both difference markers appear together.

## Inspect the same step on one wire

Select the **Qubits** view or a wire label. The [single-qubit walkthrough](qubit-inspector.md) shows how the inspector derives a Bloch vector, a density matrix and an entanglement history from the same trace.

## Controls and scope

- **Ctrl+Enter** or **Cmd+Enter** runs the current draft. Outside the editor and form controls, use Left and Right to step and Home and End to jump to the ends.
- Select a gate, history row or basis row directly. The file tab’s close control starts a new two-qubit program. The pin control clears an existing reference.
- **Session → Download** saves a successful run’s sources, position, breakpoints, inspector settings and current exercise. Use **Open file** or **Paste JSON** to replay it. Unsaved edits stay in memory. See the [guide and session walkthrough](sessions.md).
- The simulator accepts 1–6 qubits and up to 60 gates in a restricted OpenQASM 2 program. All runs start in the all-zero state. **Statevector** and **Qubits** show the ideal trace. [Measure and Edit gates](experiments.md) add simulated noisy measurements and visual circuit editing.

## Reproduce the checks

From the project root, run `.\.venv\Scripts\python.exe -m pytest -q backend`. From `frontend`, use the following checks.

| Command | Coverage |
| --- | --- |
| `npm.cmd test` | 60 unit tests for phase alignment, qubit reductions, entropy, bit ordering, formatting, breakpoints and session validation |
| `npm.cmd run test:live` | 23 integration tests in `tests/live-api.test.ts` using the real TypeScript client, Vite proxy and FastAPI service, including replay and guided repairs |
| `npm.cmd run build` | Strict TypeScript checks and the Vite production build |
| `npm.cmd run test:sites` | Four static routing and packaging checks after building |

For a later restart, use two PowerShell terminals with the project root as the starting directory. The local checkout already has its dependencies. On a fresh checkout follow the root README, including `npm.cmd ci` in `frontend`.

**FastAPI**

~~~powershell
.\.venv\Scripts\python.exe -m uvicorn qscope.main:app --host 127.0.0.1 --port 8000
~~~

**Vite**

~~~powershell
Set-Location frontend
npm.cmd run dev -- --port 5173 --strictPort
~~~

The live tests use the default frontend port. Both servers are local. A deployment would also need to route `/api` to the Python service.
