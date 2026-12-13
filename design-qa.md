# QScope workspace design review

13 December 2026 · React workspace connected to local FastAPI

final result: passed

## Findings

**No open P0, P1 or P2 issues in the reviewed flow.** The default trace opens at step 3 of 5 with the Z gate, history row, source line 7 and `|11⟩` amplitude selected. The output distinguishes a π phase shift from a change in measurement probability.

### Source and captures

| Evidence | Context |
| --- | --- |
| Approved visual reference | Merged desktop design, 1487 × 1058 pixels |
| Implementation | [Local QScope](http://127.0.0.1:5173/), `phase_error.qasm` with `reference.qasm` pinned. Fresh load, changed-only switch off, no menu open. |
| Full comparison | In-session browser screenshots of the reference on the left and the live app on the right. Temporary local comparison page at `http://127.0.0.1:5180/`. A 1488 × 1058 CSS pixel frame on each side kept the scale identical. The source expanded horizontally by one pixel. Both frames were reduced together for review. |
| Detail comparisons | Matched crops of the source, circuit, phase comparison and basis rows in the same browser session. The signed bars, reference and working line numbers, labels, changed row and phase values were checked together. |
| Responsive checks | Direct browser captures at desktop, tablet and phone sizes. The default browser view was 1185 × 901 CSS pixels. The full desktop check used 1487 × 1058, the tablet used 768 × 1024 and the phone used 390 × 844. Desktop pixel ratio was 1. Layout comparisons use CSS pixels. Canvas drawing accounts for device pixel ratio. |

The screenshots were inspected inline during development. They are session evidence. The temporary comparison page is separate from the app, and this report does not bundle a screenshot archive. Reopen the local app with the default example to reproduce the reviewed state.

### Review history

| Priority and status | Evidence | Change and recheck |
| --- | --- | --- |
| P2 · resolved | The initial circuit spread the outer columns too far apart. At desktop size the first and last centers sat near x=683 and x=1356. The design placed them near x=699 and x=1308. | Adjusted the wire label allowance and right margin. In the repeated side-by-side capture the five gate centers, highlighted column and wire endpoints aligned closely with the source. |
| P2 · resolved | The phone initially jumped down to the selected gate and hid the toolbar and opening source lines. | Scoped scrolling to the editor, history and circuit containers in `SourceEditor.tsx`, `App.tsx` and `Circuit.tsx`. A fresh 390 × 844 capture showed the toolbar, file tab and beginning of the program at the top of the page. |
| P3 · acceptable | The selected line has a slim blue gutter rule in place of the mockup’s chevron. The waveform logo and signed-bar spacing have minor optical differences. | Kept the CodeMirror marker, generated local logo and centered zero axes. The full and focused views retained the active state, signs and labels. |

## Open Questions

No unresolved decisions block local use. The desktop image defines the visual target. Tablet and phone arrangements are responsive adaptations. The review covered a browser at several viewport sizes. Physical-device and screen-reader testing remain unverified.

## Implementation Checklist

- [x] **Hierarchy.** The toolbar is about 61 px tall at the desktop target. The left divider sits near x=489. The source and history split falls near y=506. The circuit and comparison end near y=397 and y=713 respectively.
- [x] **Appearance.** White surfaces, fine dividers, cobalt `#0037ff` for selection and orange `#db3205` for changed amplitudes. Local Inter and IBM Plex Mono fonts distinguish controls from code. Text, signs and position support the color cues.
- [x] **Circuit and inspector.** The top wire is q0. The selected gate and line match the trace. The reference displays +0.7071, the working value displays −0.7071 and the probability remains 50%. The phase shift is π.
- [x] **Navigation.** Checked direct step selection, Next, keyboard stepping, the initial state, basis selection and the changed-only switch. At step 2 the filtered view is empty. Step 5 shows disjoint outcomes and probability changes.
- [x] **Run and recover.** Checked line 7 with an invalid qubit, the labeled previous result, the identity correction and the S-gate variation. Also checked the GHZ example and pin and clear actions. Restored the default example. The final browser console check returned no warnings or errors.
- [x] **Responsive layout.** At tablet size the editor and history sit above a full-width circuit. At phone size the panels stack. The selected gate no longer moves the entire document on initial load.
- [x] **Automated verification.** 68 Python tests, 6 inspector unit tests, 8 live TypeScript-to-FastAPI checks and 4 static packaging checks passed. TypeScript and the production build passed. The live suite uses actual HTTP requests. Browser interaction and visual checks were performed separately.

## Follow-up Polish

The highest-value future review is a short usability session. Ask a person familiar with basic gates to find the first phase difference, explain why probabilities agree there and fix the program. Record where they hesitate before adjusting the layout. A second useful check is keyboard and screen-reader navigation on a six-qubit, 60-gate circuit.

## Single-qubit inspector review

The [qubit tour](http://127.0.0.1:5173/#qubit-tour) uses the same circuit, editor and history. Verified the following in the local browser.

- A 1280 × 720 desktop capture initially hid the bottom of the entropy chart. Giving the sphere a bounded grid row and reducing the circuit height in qubit mode resolved the issue. The repeated capture showed the whole inspector and chart in a 472 px tall panel, without a vertical scrollbar.
- Verified a narrow desktop at 861 × 768, a tablet at 768 × 1024 and a phone at 390 × 844. The phone layout stacks the sphere and matrix. The document stayed within the available width.
- Drag, keyboard rotation, Home and Reset changed the camera while preserving the state. Switching between the statevector, a wire label and the entropy plot kept the shared step synchronized.
- At the tour’s third gate the browser showed purity 0.6250, length 0.5000 and entropy 0.8113 bits. The hidden phase example reported matching local states with different joint states. Reversing CX gave a local distance of 0.5000 and different indicators in the two runs.
- A six-qubit, 60-gate circuit showed the current chart point at the far right and the correct q5 state. Rerunning a single-qubit circuit with that reference pinned selected q0, displayed the alignment warning and kept the single-qubit data accessible.

The updated checks passed with 18 frontend unit tests, 11 live client/API tests, 4 packaging tests and 68 Python tests. The separate Qiskit cross-check covered 420 reductions.
