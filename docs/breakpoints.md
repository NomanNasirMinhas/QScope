# QScope · Debugging with breakpoints

Open the [local breakpoint demo](http://127.0.0.1:5173/#breakpoints). It loads the hidden phase flip with a reference pinned and two gates marked. The usual workspace starts with no marks.

## See what the phase flip changes

1. The demo opens at **step 3**, after the Z on line 7. The working amplitude for `|11⟩` is −0.7071. In the reference it is +0.7071. Both circuits give that outcome a 50% probability because `P = |a|²`.
2. Press **F8** or choose **Continue** below Trace history. At **step 5**, the final Hadamard makes the phase difference visible in the probabilities. The reference gives 00 or 11. The working program gives 01 or 10.
3. Press **Shift+F8** to jump back. Switch to **Qubits**. The selected qubit is maximally mixed at both stops. The two programs differ in their joint state even though each qubit looks identical on its own.
4. Change `z q[0];` to `id q[0];` and press **Ctrl+Enter** or **Cmd+Enter**. Run selects the first breakpoint again. The comparison flags disappear. The two orange dots stay because they are your breakpoints.

An orange dot marks a gate you chose. Blue shows the current step. The two text labels in the history come from the simulator’s comparison and work independently of both.

## Controls

| Action | How |
| --- | --- |
| Set or remove a breakpoint | Click a gate’s source line number or the circle at the right of its history row. Alternatively, Shift-click a circuit gate. |
| Toggle from the keyboard | Press F9 on the current step. Inside the editor, F9 acts on the line containing the caret. Headers, comments and the initial state have no gate. |
| Jump forward | Use Continue or F8. |
| Jump backward | Use the previous-breakpoint button beside Continue or Shift+F8. |
| Inspect an intermediate step | Use Back, Next or the ordinary gate and history controls. |
| Remove all marks | Select the × beside the breakpoint count. |

A jump skips the current stop. At either boundary the unavailable direction is disabled. You can still single-step. If a browser or laptop reserves a function key, use the on-screen controls.

## Why stops are after gates

The engine starts with `|ψ₀⟩ = |00…0⟩` and applies `|ψₖ⟩ = Uₖ|ψₖ₋₁⟩`. A stop at k selects the result of the kth gate. Use Back to inspect its input.

FastAPI computes the whole ideal trace on Run. A breakpoint selects a saved snapshot in the browser. It neither pauses a hardware job nor measures a qubit. Continuing from 3 to 5 includes the effect of gate 4, without another network request.

## Follow the implementation

Paths below are relative to `frontend/src`.

| File | What to look for |
| --- | --- |
| `App.tsx` | Stores a sorted list of marked steps and the shared cursor. A successful Run selects the first stop, then falls back to the first state difference or final gate. Pinning or clearing the reference preserves the position. |
| `SourceEditor.tsx` | CodeMirror uses the backend’s source lines. It removes clickable markers while the draft differs from the last run, and leaves Ctrl/Cmd+Enter available for Run. |
| `TraceHistory.tsx` | Each gate has separate buttons to select its snapshot and toggle its breakpoint. The count and navigation buttons use the same list. |
| `Circuit.tsx` | Draws an orange mark next to each marked column number. Shift-click toggles the mark without moving the cursor. |
| `breakpoints.ts` | Implements toggling, navigation, rerun alignment and the initial cursor position. |

The core jump logic is deliberately small. With the stops sorted numerically, the two strict comparisons avoid landing on the same stop twice.

~~~ts
const previous = stops.findLast(k => k < step)
const next = stops.find(k => k > step)
~~~

## What happens after edits

The marks belong to the last successful working trace. A failed simulation preserves that trace and its marks. A successful rerun applies the following rules.

- **Same register width and gate count.** Marks stay in their numbered slots, including after a replacement or reordering. New source line numbers come from the new trace.
- **Inserted or deleted gates.** QScope matches operations by name, ordered operands and parameter values. It scans the shorter sequence against the longer one from both ends. If both scans agree about a surviving gate, its mark follows it. For example, inserting an identity before the Z moves stops 3 and 5 to 4 and 6.
- **Ambiguous changes.** If a second identical gate makes a position ambiguous, QScope drops that mark. A width change or a rewrite with no complete ordered match clears the old marks. A notice reports how many marks were removed.

Breakpoints live in memory. Loading a different example or starting a new circuit clears them. Reloading restores the defaults for that URL. The demo link always starts with its two preset stops.

## Verify changes

From `frontend`, run `npm.cmd test` for the unit suite and `npm.cmd run test:live` with both local services running. The breakpoint tests cover numeric ordering, end conditions, repeated gates, gate edits, invalid targets and movement between the two phase-error snapshots.
