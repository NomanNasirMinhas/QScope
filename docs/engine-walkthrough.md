# QScope · From one gate to a debugging session

Start in PowerShell, inside the project. Follow the installation steps in the README first.

~~~powershell
.\.venv\Scripts\python.exe -m qscope examples/phase_error.qasm --reference examples/reference.qasm -i
~~~

The working version inserts a Z on q0. The reference puts an identity gate at that position so that every pair of steps lines up. Both circuits begin in |00⟩. At the prompt type a command and press Enter.

| Command | What to look for |
|---|---|
| `1` | After H on q0, only 00 and 01 have nonzero amplitudes. |
| `n` | The controlled X makes a Bell pair. The populated states are now 00 and 11. |
| `s` | Jump to step 3. Compare the sign on 11 and its phase in radians. |
| `n` | At step 4 even the four equal probabilities conceal the error. |
| `p` | Jump to step 5. The two distributions have no outcomes in common. |
| `b` | Move back through the saved snapshots. |
| `q` | Exit the debugger. |

## 1 · Start with the Python API

The public functions live in `backend/qscope/__init__.py`. You can use them independently of the terminal. Run `.\.venv\Scripts\python.exe` in PowerShell, then enter the following Python code.

~~~python
from qiskit import QuantumCircuit
from qscope import trace_circuit

circuit = QuantumCircuit(2)
circuit.h(0)
circuit.cx(0, 1)
history = trace_circuit(circuit)
print(history.snapshots[2].amplitudes)
print(history.snapshots[2].probabilities)
~~~

The first line of output is approximately `(0.7071, 0, 0, 0.7071)` in complex form. The second is approximately `(0.5, 0, 0, 0.5)`. Internally the engine keeps the unrounded values.

**Read next** — `backend/qscope/engine/simulator.py`, starting with the three data classes.

- A **Gate** records its name, ordered wire indices, numerical angles and optional source line.
- A **Snapshot** stores the gate just applied and the resulting complex amplitudes. Its probability property computes the squared magnitude of each amplitude.
- A **Trace** stores the qubit count and all the snapshots. The snapshot at index zero has no gate. A circuit with five gates produces six snapshots.

## 2 · How a gate changes a state

For n qubits, the state is a column of 2ⁿ complex numbers. For two qubits, index order is 00, 01, 10, 11. Read the bitstring as q1 q0. Flipping q0 changes 00 to 01.

The initial vector and its first two updates are

~~~text
start     [1, 0, 0, 0]
H on q0   [a, a, 0, 0]       a = 1/√2
CX 0→1    [a, 0, 0, a]
~~~

A Hadamard mixes the two amplitudes for which only its target bit differs. It replaces the pair (u, v) with ((u + v)/√2, (u − v)/√2). The controlled X flips q1 only where q0 equals 1. It therefore carries the 01 amplitude to 11.

Each gate applies a unitary transformation, written ψₖ = Uₖ ψₖ₋₁. The engine delegates this operation to Qiskit.

~~~python
state = state.evolve(op, qargs=list(qubits))
history.append(_snapshot(gate, state))
~~~

The order of the wire indices matters. In a CX the first wire controls the second. QScope copies the resulting complex numbers into immutable tuples. Moving backward changes an index. It does not require matrix inversion or another simulation.

At the current limit the trace contains at most 61 × 64 = 3,904 complex amplitudes. In general the storage grows as (gate count + 1) × 2ⁿ, which explains the six-qubit cap.

## 3 · The hidden phase error

For a complex amplitude α = x + iy, Born's rule gives P = |α|² = x² + y². In particular, +a and −a both give 1/2. The Z gate multiplies amplitudes by −1 where the target bit equals 1. At step 3 the reference and working states are

~~~text
reference    (|00⟩ + |11⟩) / √2
working      (|00⟩ − |11⟩) / √2
~~~

The amplitude on 11 now points in the opposite direction in the complex plane. Its phase relative to 00 changed by π radians. The file `engine/analyzer.py` computes the angle of each amplitude multiplied by the complex conjugate of the anchor amplitude. Subtracting the anchor's phase this way cancels a common rotation. Phase is undefined for a zero amplitude, so the inspector shows a dash. If no basis state is occupied in both traces, the terminal labels separate anchors.

The final two Hadamards let the amplitudes interfere. Applying the pair rule from section 2 yields the following vectors.

~~~text
                 Reference           Working
Step 4           [1,1, 1,-1]/2       [1,1,-1, 1]/2
Step 5           [a,0, 0, a]         [0,a, a, 0]
~~~

The sign change determines which terms cancel. At the end, the reference always gives equal bits and the working copy always gives opposite bits.

## 4 · Why the debugger reports two steps

Open `backend/qscope/engine/comparator.py`. For each aligned pair of normalized states the code computes two numbers.

**Fidelity** measures squared state overlap. The complex inner product conjugates the first vector.

~~~python
overlap = np.vdot(a.amplitudes, b.amplitudes)
fidelity = min(1.0, float(abs(overlap) ** 2))
~~~

At step 3 the overlap is 1/2 − 1/2 = 0. The states are orthogonal. If every amplitude had gained the same phase, the magnitude of the overlap would still be 1. A global phase has no observable effect here.

**Total variation distance** measures the gap between the two computational-basis distributions.

~~~text
D = ½ × sum of |Pᵢ − Qᵢ| over all outcomes
~~~

At step 3 the distributions agree and D = 0. At step 5 the four absolute differences are 1/2 each and D = 1. The factor of 1/2 avoids counting the same probability mass twice.

| Step | Gate in working copy | Fidelity | TV distance |
|---|---|---:|---:|
| 0 | Input | 1 | 0 |
| 1 | H | 1 | 0 |
| 2 | CX | 1 | 0 |
| 3 | Z | 0 | 0 |
| 4 | H | 0 | 0 |
| 5 | H | 0 | 1 |

The first marker records the earliest step with 1 − F greater than 10⁻⁹. The other records the earliest D greater than 10⁻⁹. Comparisons use full precision before display rounding. This tolerance is configurable in Python. The two tests have different sensitivities near zero, so examine the numerical values for tiny rotations.

**Interpretation** — This comparison describes one input and one alignment of gates. It cannot prove that two entire circuits implement the same transformation. Z on |0⟩ leaves it unchanged, but Z on |+⟩ produces |−⟩.

## 5 · Run a small experiment

Try fixing the working copy in memory. This leaves the examples on disk unchanged.

~~~python
from pathlib import Path
from qscope import compare_traces, trace_qasm

folder = Path("examples")
reference = trace_qasm((folder / "reference.qasm").read_text())
source = (folder / "phase_error.qasm").read_text()
for gate in ("z", "x", "id"):
    trial = trace_qasm(source.replace("z q[0];", f"{gate} q[0];"))
    result = compare_traces(reference, trial)
    print(gate, result.first_state_step, result.first_probability_step)
~~~

Expected output

~~~text
z 3 5
x 3 3
id None None
~~~

The X gate moves probability mass immediately. The identity leaves both traces aligned. In `engine/parser.py`, the loader checks source length, register width, gate count and each indexed instruction before using Qiskit's parser. It keeps the source line beside the gate, so instruction 3 can point back to line 7.

## 6 · Verify the engine

Exit the Python prompt with `exit()`. Run the following commands at the project root.

~~~powershell
.\.venv\Scripts\python.exe -m pytest -q backend
.\.venv\Scripts\python.exe benchmarks/compare.py
~~~

Start with `backend/tests/test_phase_flip.py` for the hand-calculated expectations. Then read `test_engine.py` for global phases, immutable history, convergence and deterministic generated circuits. The tests compare against both analytical cases and Qiskit's full-circuit evolution. The benchmark measures parsing two circuits, tracing both and comparing them. It excludes interpreter startup, disk reads, network latency and rendering.

## Further reading

- [Qiskit statevectors and evolution](https://quantum.cloud.ibm.com/docs/en/api/qiskit/qiskit.quantum_info.Statevector)
- [Qiskit bit ordering](https://quantum.cloud.ibm.com/docs/en/qiskit/bit-ordering)
- [Qiskit OpenQASM 2 parser](https://quantum.cloud.ibm.com/docs/en/api/qiskit/qasm2)
