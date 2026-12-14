# QScope browser workspace

This is the React and TypeScript interface to the [FastAPI service](../docs/api-walkthrough.md). See the [two-terminal setup](../README.md#open-the-react-debugger) and [guided code walkthrough](../docs/frontend-walkthrough.md).

## Development

Use a current Node installation with npm. Run these commands from this directory. Run the install command once after cloning or when the lockfile changes.

~~~powershell
npm.cmd ci
npm.cmd run dev -- --port 5173 --strictPort
~~~

Vite serves the debugger on [localhost](http://127.0.0.1:5173/) and forwards requests under `/api` to `http://127.0.0.1:8000`. Set `QSCOPE_API` before starting Vite to change the backend origin. Keep the sibling `examples` directory in place for development and builds. Vite imports the circuits as text.

## Sessions and guided exercises

Open **Examples → Guided exercises** to choose a lesson. Try the [phase guide](http://127.0.0.1:5173/#guide-phase) from the start or open the [sample session](../examples/phase_error.qscope.json) using **Session → Open file**. Download a successful run or copy its JSON to resume later. See [how replay and answer checking work](../docs/sessions.md).

## Measurements and the visual editor

Open the [noisy Bell experiment](http://127.0.0.1:5173/#measure) or choose **Measure**. [The experiment guide](../docs/experiments.md) covers the ensemble, sampled error histories, collapse, CSV export and editing gates. Version 2 sessions carry the measurement settings and seed. **Edit gates** works with the last successful source and supports drag-and-drop and keyboard controls.

## Breakpoints

Try the [two-stop debugging demo](http://127.0.0.1:5173/#breakpoints). The editor, history and circuit share marks on one-based gate positions. F8 and Shift+F8 jump between the existing snapshots. See the [breakpoint walkthrough](../docs/breakpoints.md) for examples, shortcuts and the rerun rules.

## Single-qubit inspector

Select a wire or use **Qubits** to inspect the current step. The [qubit tour](http://127.0.0.1:5173/#qubit-tour) loads a reversible entangling circuit. See the [code and math walkthrough](../docs/qubit-inspector.md) for the numerical methods and validation.

## Checks

| Command | What it verifies |
| --- | --- |
| `npm.cmd test` | Amplitudes, relative phase, partial traces, Bloch vectors, entropy, numeric formatting, breakpoint rebasing and session validation. Runs offline. |
| `npm.cmd run test:live` | Real requests from the TypeScript client through Vite on port 5173 to FastAPI. Includes session replay and guide checks. Requires both local servers. |
| `npm.cmd run build` | Strict TypeScript checks, Vite production build and static packaging. |
| `npm.cmd run test:sites` | Static routing and package contents after a build. |

The built browser assets in `dist/client` need a server routing `/api` to FastAPI. The local Vite preview includes that proxy. The static package alone cannot simulate circuits.

## State model

`App.tsx` owns the draft, the last successful run, a step index, breakpoints, inspector settings and guide progress. Snapshot 0 is the input state. Snapshot k follows the operation at array index k − 1. The editor, history, circuit and inspector all read this same step. A pin captures the last successful source. The browser never writes into the project files. Reloading restores the example specified by the URL, with the phase flip as the default.
