# QScope · Save a debugging session and solve three circuits

## A two-minute demonstration

1. In [QScope](http://127.0.0.1:5173/), choose **Session → Open file** and select [phase_error.qscope.json](../examples/phase_error.qscope.json). On a phone the folder icon opens **Session**.
2. The editor highlights `z q[0];` at step 3. The only changed row is `|11⟩`. Compare the two signs and check the probabilities, then choose **Check answer → Next task**.
3. Switch to **Qubits**, choose **q1** and select **Reference**. Choose **Session → Download**. Press **F8** to move forward, then open the downloaded file. You should return to task 2 at step 3 with q1 and the reference still selected.
4. Return to **Statevector**, press **F8** again and check the answer. Choose **Next task**, replace `z q[0];` with `id q[0];`, and press **Run**. **Check answer → Finish** closes the guide and keeps your repaired circuit.
5. Try **Session → Copy JSON**. To replay the text, choose **Paste JSON**, paste, and select **Open session**. If clipboard access is unavailable, the dialog shows text for manual copying.

The guide resumes at the saved task. Press **Check answer** again to get fresh feedback. **Restart** reloads the original exercise. Closing a guide leaves your circuit in place.

## What the guides teach

### [The hidden phase flip](http://127.0.0.1:5173/#guide-phase)

After H and CX, the reference is the Bell state `(|00⟩ + |11⟩)/√2`. At step 3 the working Z changes it to `(|00⟩ − |11⟩)/√2`. The inner product is `(1 − 1)/2 = 0`. Both signs still give `|±1/√2|² = 1/2`. A computational-basis measurement misses that relative phase.

The debugger compares the states with fidelity `F = |⟨reference|working⟩|²` and their basis probabilities with total variation distance `D = ½ Σᵢ |pᵢ − qᵢ|`.

| After step | F | D | What you can observe |
|---|---|---|---|
| 2 · CX | 1 | 0 | Both runs prepare the same Bell pair. |
| 3 · Z versus identity | 0 | 0 | The sign changes on one of two occupied rows. |
| 4 · H on q0 | 0 | 0 | Each outcome has probability ¼ in both runs. |
| 5 · H on q1 | 0 | 1 | Only 00 and 11 remain in the reference. Only 01 and 10 remain in the working run. |

Replacing Z with identity keeps the gate positions aligned. Deleting it would leave two different trace lengths.

**A harder experiment.** Replace Z with `ry(0.00001) q[0];`. For this input, `1 − F = sin²(θ/2) ≈ 2.5 × 10⁻¹¹`. After the first closing H, `D = |sin θ|/2 ≈ 5 × 10⁻⁶`. Only D crosses the comparator’s `10⁻⁹` tolerance. This is why a repair must clear both markers at every step. Such a match applies to the prepared input. Proving equivalence for all inputs would need a different test.

### [The reversed control](http://127.0.0.1:5173/#guide-cx)

Select step 2. H has prepared q0 in superposition, but q1 is still zero. With q1 controlling the X, the register stays in `(|00⟩ + |01⟩)/√2`. QScope writes q0 on the right. Change the gate to `cx q[0],q[1];` and rerun. The second term becomes `|11⟩`, recovering the reference Bell pair.

### [Three-qubit correlations](http://127.0.0.1:5173/#guide-ghz)

Select q2 and step 3. The second CX produces `(|000⟩ + |111⟩)/√2`. Tracing out q0 and q1 removes the cross terms because `⟨00|11⟩ = 0`. The remaining matrix is `ρ₂ = I/2`, with purity `Tr(ρ₂²) = 1/2` and entropy `−Σ λ log₂ λ = 1` bit. In **Statevector**, select `|111⟩`. The register has two equally likely outcomes, and the three bits always agree. The pure-state assumption makes the mixed marginal evidence of entanglement across q2 versus the other two wires.

## Follow a session through the code

1. [App.tsx](../frontend/src/App.tsx) owns the draft, last successful run, selected step, breakpoints, view and guide progress. Keeping the view here lets the inspector switch tabs without forgetting the last chosen qubit or basis row. Save and answer checking require a successful run of the current source.
2. [SessionDialog.tsx](../frontend/src/SessionDialog.tsx) turns the checkpoint into a local JSON download or clipboard text. Opening a file and pasting text use the same replay path. Escape cancels an in-flight restore.
3. [sessionFile.ts](../frontend/src/sessionFile.ts) decodes the fields, normalizes line endings and checks sizes and types. [trace.ts](../frontend/src/trace.ts) sends only the two source strings to `POST /api/trace`, using `null` for a missing reference. The simulator recomputes the trace even if someone adds fake results to the file.
4. The fresh trace determines whether the requested gate, breakpoints, qubit, basis row and comparison settings exist. Only then does `restore` apply the checkpoint and refresh the editor. Invalid input leaves the previous workspace available. A normal edit and rerun can instead clear settings that no longer fit.
5. [guides.ts](../frontend/src/guides.ts) checks the selected step against the comparison, or computes q2’s first entangled snapshot using [reduceQubit](../frontend/src/qubit.ts). Observation tasks use the original circuits. Repair tasks allow edits to the working circuit and keep the original reference. [GuideBanner.tsx](../frontend/src/GuideBanner.tsx) displays hints, feedback and progress.

## What version 1 saves

| Field | Meaning |
|---|---|
| `format` and `version` | `qscope-session` and the integer `1` |
| `working` and `reference` | Each carries a plain `.qasm` filename and source text. Reference can be `null`. |
| `step` and `breakpoints` | Step 0 is the input. Each distinct positive breakpoint marks the snapshot after a gate. |
| `view` | Inspector, zero-based qubit and basis indices, changed-only filter and reference toggle. A null basis uses automatic row selection. |
| `guide` | Guide ID and zero-based task, or `null` for independent debugging. |

Files are plain text. Review both sources and their comments before sharing. The debugger has no session storage service or automatic backup. Reloading starts from the example specified in the URL. A file omits unrun drafts, editor history, camera angles and simulation results. Reopening requires the simulation API. Limits are 256 KiB per file, 16 KiB per source, six qubits and 60 gates.

## Version 2 adds measurement settings

Once you open **Measure**, the session includes `view.experiment` with evolution mode, channel, probability, shots, seed and measurement wire. The version becomes 2. Earlier sessions still open. A saved measurement view checks the trace, then recomputes the noisy results before the workspace changes. [Open the noisy Bell example](../examples/noisy_bell.qscope.json) or read the [replay rules](experiments.md#http-and-replay).

## Reproduce the checks

See [frontend checks](../frontend/README.md#checks) and the [project setup](../README.md#open-the-react-debugger). The [session tests](../frontend/src/sessionFile.test.ts) exercise round trips, malformed files and out-of-range selections. The [live tests](../frontend/tests/live-api.test.ts) cover replay, cancellation, both repairs, the small rotation and the GHZ selections. To test recovery manually, change the copied JSON’s version to 99 and try opening it. Close the error dialog and check that your previous step and marks remain.
