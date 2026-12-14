# QScope

Debug small quantum circuits gate by gate. Find the first relative phase error, inspect a qubit’s reduced state, or compare ideal predictions with simulated shots under noise.

[Watch the 76-second walkthrough](docs/qscope-walkthrough.mp4) · [Run the Bell notebook](examples/noisy_bell.ipynb) · [Read the engineering notes](docs/release-checks.md)

![QScope measurement inspector with exact, sampled and conditional probabilities](docs/measurement.jpg)

## Open the React debugger

Open [QScope](http://127.0.0.1:5173/) when both local services are running. To start them again, use two PowerShell terminals from the project root. For a fresh checkout, install the Python package as described below and run `npm.cmd ci` once inside `frontend`. Local verification used Node.js 26.13.1.

**Terminal 1 · FastAPI**

~~~powershell
.\.venv\Scripts\python.exe -m uvicorn qscope.main:app --host 127.0.0.1 --port 8000
~~~

**Terminal 2 · React and Vite**

~~~powershell
Set-Location frontend
npm.cmd run dev -- --port 5173 --strictPort
~~~

The debugger opens at the Z gate on line 7. Inspect `|11⟩` at step 3, select step 5 to see the effect on probabilities, then replace `z q[0];` with `id q[0];` and press **Run**. Both difference markers should disappear. The [React walkthrough](docs/frontend-walkthrough.md) follows this example from the editor through FastAPI and back. To keep your work, run the draft successfully and choose **Session → Download** before leaving the page.

## Measure a noisy Bell pair

Open the [measurement demo](http://127.0.0.1:5173/#measure) or choose **Examples → Noisy Bell pair**. With independent 10% X errors after CX, the two wires disagree 18% of the time. Switch between the ensemble and a sampled trajectory, adjust the shot count, inspect the projected state and export a CSV. [Read the mathematical walkthrough](docs/experiments.md) or open the [saved experiment](examples/noisy_bell.qscope.json) via **Session → Open file**.

**Edit gates** opens a palette of 14 operations. Drag them into the sequence, adjust operands and rotation angles, then choose **Apply and run**. A single editor undo restores the previous source.

## Debug a circuit with a guide

Choose **Examples → Guided exercises** or open one of the local guides below. Each starts at step 0. Select a gate or a basis row, inspect a qubit, or edit the circuit as the guide requests. Use **Check answer** for feedback based on the live simulation.

| Guide | Question |
|---|---|
| [The hidden phase flip](http://127.0.0.1:5173/#guide-phase) | How can two orthogonal states produce the same measurement probabilities? |
| [The reversed control](http://127.0.0.1:5173/#guide-cx) | Why does a controlled X leave the state untouched when the operands are reversed here? |
| [Three-qubit correlations](http://127.0.0.1:5173/#guide-ghz) | How can q2 look random while the three outcomes always agree? |

## Share a reproducible session

Try **Session → Open file** with [phase_error.qscope.json](examples/phase_error.qscope.json). The debugger reopens at step 3 with `|11⟩` selected, the changed-only filter on and breakpoints at steps 3 and 5. Press **F8** to see interference change the outcomes.

**Download** and **Copy JSON** include your source, any pinned reference, debugger settings and current task. Review the plain text before sharing it. QScope reruns the sources through FastAPI when opening a session. The [session walkthrough](docs/sessions.md) explains the file format, validation, exercises and math.

## Jump between breakpoints

Open the [breakpoint demo](http://127.0.0.1:5173/#breakpoints) to compare the phase change at step 3 with its effect on probabilities at step 5. Use **Continue** or **F8** to go forward and **Shift+F8** to return.

Click a gate's line number, toggle its circle in Trace history or Shift-click a gate. **F9** toggles the selected step or the line under the editor caret. Each stop shows the snapshot immediately after the gate. Run selects the first marked step. The [breakpoint walkthrough](docs/breakpoints.md) covers the code, shortcuts and how the debugger handles edits.

## Inspect one qubit

Choose **Qubits** above the circuit or select any wire label. [Open the interactive qubit tour](http://127.0.0.1:5173/#qubit-tour) and select steps 2, 3 and 4 on the entropy chart. Watch q0 move from the surface of the Bloch sphere into its interior and back. The probability of zero stays at 75% throughout these steps.

- Drag the sphere to rotate the view or focus it and use the arrow keys. Home resets the camera.
- Inspect the 2×2 reduced density matrix, Bloch coordinates, purity and entanglement entropy. Switch between **Reference** and **Working** on aligned runs.
- The indicator describes one qubit versus the rest of a pure register. It cannot identify which pairs in a multi-qubit circuit are entangled.

The [single-qubit walkthrough](docs/qubit-inspector.md) explains the partial trace, the demonstration circuit and the independent numerical check. With Node capable of running TypeScript directly, run `.\.venv\Scripts\python.exe benchmarks/validate_qubits.py` to compare the browser math with Qiskit on 420 reduced states.

## Try the hidden phase flip

After installation, run this command in PowerShell from the repository root.

~~~powershell
.\.venv\Scripts\python.exe -m qscope examples/phase_error.qasm --reference examples/reference.qasm -i
~~~

Enter `s` for the first state difference, `p` for the first probability difference, `n` or `b` to step, an index to jump, and `q` to exit. Press Enter after each command.

At step 3 a Z flips the sign of the amplitude of |11⟩. Both circuits still assign 50% to 00 and 50% to 11. Two Hadamards later the output distributions have no outcomes in common. Follow the [worked example and source walkthrough](docs/engine-walkthrough.md) to see why.

Other examples

~~~powershell
.\.venv\Scripts\python.exe -m qscope examples/ghz.qasm
.\.venv\Scripts\python.exe -m qscope examples/reversed_cnot.qasm --reference examples/bell.qasm --step 2
~~~

## Local HTTP API

From the project root, start the server in PowerShell. Skip this command if the service is already running.

~~~powershell
.\.venv\Scripts\python.exe -m uvicorn qscope.main:app --host 127.0.0.1 --port 8000
~~~

Open [interactive docs](http://127.0.0.1:8000/docs), expand **POST /api/trace** and execute the prefilled example. Expect `firstStateStep` 3 and `firstProbabilityStep` 5. Use [health](http://127.0.0.1:8000/api/health) to check the server. Press Ctrl+C in the serving terminal to stop a foreground run.

For a trace from your own files, use the [API walkthrough](docs/api-walkthrough.md). It explains the JSON fields, error handling and browser integration. This server is for local development. Keep it on loopback.

## Fresh installation

Use Python 3.12 or later with compatible Qiskit and NumPy wheels. The local test environment uses Python 3.15.2 on Windows. From the repo root on a new machine, create a virtual environment and install the editable Python package.

~~~powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -e "./backend[dev]"
~~~

For the tested Windows Python 3.15 dependency versions, add `-c backend/constraints-win-py315.txt` to the pip command. On Linux or macOS use `.venv/bin/python` in place of the Windows executable. The installer also exposes a `qscope` command inside the environment.

## Python API

~~~python
from qiskit import QuantumCircuit
from qscope import trace_circuit

pair = QuantumCircuit(2)
pair.h(0)
pair.cx(0, 1)
trace = trace_circuit(pair)
print(trace.snapshots[2].probabilities)
~~~

Use `trace_qasm(text)` to load source with line numbers and `compare_traces(reference, working)` for a comparison. Each trace starts with the input at step 0. Qubit 0 is the rightmost bit. The comparison assumes equal qubit counts and one-to-one gate alignment. A match for one input cannot establish full circuit equivalence.

## Supported inputs

- Circuits with 1–6 qubits and at most 60 gates. Input starts in the all-zero state.
- Python accepts bound Qiskit circuits. The text loader accepts a restricted OpenQASM 2 subset up to 16 KiB, using the three header lines in [bell.qasm](examples/bell.qasm), one indexed gate per line, and optional `//` comments.
- Supported gates are `id h x y z s t rx ry rz cx cz swap`. Angles in text may be decimals or simple multiples of pi such as `-3*pi/4`.
- Statevector and Qubits show ideal evolution. Measure adds independent Pauli errors and separate Z-basis measurements of each circuit prefix. The source language excludes measurement instructions, resets, barriers, custom gates, arbitrary includes and dynamic control.
- The [Python sampler adapter](docs/experiments.md#python-sdk-and-sampler-jobs) can submit a measured circuit to a supplied V2 sampler. The browser never runs hardware jobs.

## Development

The [GitHub workflow](.github/workflows/engine.yml) runs Python, frontend, production packaging and live API checks on pushes and pull requests. See the [frontend checks](frontend/README.md#checks) for local commands.

~~~powershell
.\.venv\Scripts\python.exe -m pytest -q backend
.\.venv\Scripts\python.exe -m ruff check backend benchmarks
.\.venv\Scripts\python.exe -m ruff format --check backend benchmarks
.\.venv\Scripts\python.exe benchmarks/compare.py
.\.venv\Scripts\python.exe benchmarks/experiments.py
~~~

| Location | Purpose |
|---|---|
| [engine](backend/qscope/engine) | Snapshot simulation, relative phase, comparison and input validation |
| [main.py](backend/qscope/main.py) | FastAPI application and request validation handler |
| [api](backend/qscope/api) | HTTP routes, request models and response serialization |
| [cli.py](backend/qscope/cli.py) | Command-line display and navigation |
| [tests](backend/tests) | Analytical cases, generated circuits, input checks and interactive tests |
| [examples](examples) | Six circuits, two portable sessions and a notebook |
| [VS Code extension](integrations/vscode) | Inspect a local OpenQASM buffer and jump to a gate |
| [benchmarks](benchmarks) | Simulation timings and an independent Qiskit check of the inspector |
| [frontend](frontend) | React debugger, TypeScript API client, Vite settings and browser-side tests |
| [React walkthrough](docs/frontend-walkthrough.md) | Follow a phase error through the UI and reproduce the tests |
| [Design review](design-qa.md) | Visual comparisons and interaction checks |
| [MVP plan](docs/mvp-plan.md) | Original roadmap and acceptance criteria |
