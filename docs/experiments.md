# QScope · Measurements, noise and the gate editor

## Predict a Bell experiment

Open the [noisy Bell pair](http://127.0.0.1:5173/#measure) or select **Examples → Noisy Bell pair**. The same experiment is available as a [portable session](../examples/noisy_bell.qscope.json) and a [Python notebook](../examples/noisy_bell.ipynb).

![Noisy Bell pair with q0 measured, showing probabilities before and after collapse](measurement.jpg)

H puts q0 in the plus state. The following CX creates an equal superposition of 00 and 11. A bit flip directly after H has no observable effect here because X leaves the plus state unchanged. After CX, flipping just one of its two wires causes disagreement. If each wire flips independently with probability `p`, the disagreement probability is

$$P(01)+P(10) = p(1-p)+(1-p)p = 2p(1-p).$$

At `p = 0.1` the bits disagree 18% of the time. The two 9% rows are physically meaningful, even when a small sample happens to miss one.

| Basis | Ideal | Ensemble | Counts out of 1,024 with seed 42 | Conditional on q0 = 1 |
|---|---:|---:|---:|---:|
| 00 | 50% | 41% | 445 | 0% |
| 01 | 0% | 9% | 67 | 18% |
| 10 | 0% | 9% | 81 | 0% |
| 11 | 50% | 41% | 431 | 82% |

Qubit 0 is the rightmost bit. The selected outcome q0 = 1 has probability 50%. The two surviving joint probabilities therefore become `0.09/0.50` and `0.41/0.50`.

### Read the controls

- **Ensemble** evolves the density matrix averaged over independent gate errors. **Trajectory** samples one history and shows each Pauli error in that history. Shots in this mode repeatedly measure that same path. Change the seed to get another history.
- **After each gate** selects X, Z or a uniform choice of X, Y and Z. **Per wire** is the total error probability on each operand, including identity slots. Idle wires receive no extra noise.
- **Shots** sets 1 to 100,000 full-register samples per step. **New sample** increments the seed. **Observed** gives the count divided by shots. **Distance** compares the predicted register distribution to the ideal one using total variation distance, independently of sampling error.
- **Measure** chooses the whole register or a single wire for a separate simulated measurement. The last column gives the conditional distribution after that outcome. **Purity** compares the full register before and after this projection.
- **CSV** downloads the current step’s distribution. The **Session** dialog preserves the circuit and settings so another person can reproduce the run.

Each step asks what would happen if execution stopped there. Measuring step 2 has no effect on the input to step 3. This supports backward navigation. Mid-circuit measurements with feedback, resets, readout errors, relaxation, crosstalk and device calibration are outside this model. **Statevector**, **Qubits** and the reference comparison continue to show ideal evolution. The pure-state entanglement test is never applied to a noisy density matrix.

## Edit without losing the source

Open the [phase-flip example](http://127.0.0.1:5173/), select step 3, and choose **Edit gates → ID → Replace → Apply and run**. Both comparisons now agree for the prepared input. Undo once in the source editor and run again to recover the bug.

The palette supports all 14 accepted gates. Select an existing instruction to load its operands. Choose a new gate, set its wires or rotation angle, and drop it onto a step to insert before that step. Drag a sequence row to move it to a new position. The insert, move, replace and remove buttons support keyboard and touch. Change the register declaration in the source editor to add wires, then run it before opening the palette.

[gateProgram.ts](../frontend/src/gateProgram.ts) uses source line numbers from the parser. Each sequence entry holds its original line and the blank lines or comments above it. Standalone comments remain at their slots. A trailing comment travels with its gate during a move. [GateEditor.tsx](../frontend/src/GateEditor.tsx) edits a temporary sequence until you apply it. [SourceEditor.tsx](../frontend/src/SourceEditor.tsx) makes that update one CodeMirror transaction. FastAPI validates the resulting source as usual.

## Trace the simulator

[experiment.py](../backend/qscope/engine/experiment.py) receives a validated trace. A gate first maps the register to `UρU†`. On each operand the ensemble applies

$$\rho'=(1-p)\rho+\frac{p}{|S|}\sum_{P\in S} P\rho P^\dagger,$$

where `S` is one of `{X}`, `{Z}` or `{X,Y,Z}`. In the third case the probability of each individual Pauli is `p/3`. A trajectory instead applies a single sampled operator to the pure state. The Pauli convention matters when comparing error parameters across tools.

For each prefix, diagonal entries give the Born probabilities. Multinomial sampling produces the full histogram without simulating the circuit once per shot. For a single outcome `m`, the simulator keeps the row and column indices allowed by the projector and normalizes the remaining block.

$$p_m=\mathrm{Tr}(P_m\rho), \qquad \rho_m=P_m\rho P_m/p_m.$$

This preserves the coherences within the retained subspace. Purity is `Tr(ρ²)`. A mixed ensemble can remain mixed after observing one qubit. A complete computational-basis projection gives a pure basis state.

### HTTP and replay

Send this JSON to `POST /api/experiment` using the [local API docs](http://127.0.0.1:8000/docs).

~~~json
{
  "source": "OPENQASM 2.0;\ninclude \"qelib1.inc\";\nqreg q[2];\nh q[0];\ncx q[0],q[1];",
  "mode": "ensemble",
  "channel": "bit",
  "probability": 0.1,
  "shots": 1024,
  "seed": 42,
  "wire": 0
}
~~~

`mode` accepts `ensemble` or `trajectory`. `channel` accepts `bit`, `phase` or `pauli`. A null wire measures the whole register. The response is an array from step zero to the last gate. Each entry contains `probabilities`, `counts`, `purity`, `outcome`, `outcomeProbability`, `postProbabilities`, `postPurity` and the current gate’s `errors`. The browser accumulates the error history through the current step.

[Measurement.tsx](../frontend/src/Measurement.tsx) fetches all steps together. Changing source or settings cancels earlier requests. Scrubbing steps reuses the result. The simulator splits a seed into independent PCG64 streams for errors, one projection per step and histogram samples. Changing shots leaves the sampled errors and projections alone. Exact sample sequences should be compared using the same QScope and NumPy versions. For new versions, compare probabilities and statistical behavior as well.

## Python SDK and sampler jobs

~~~python
from qiskit import QuantumCircuit
from qiskit.primitives import StatevectorSampler
from qscope import experiment, job_counts, submit_sampler, trace_circuit

circuit = QuantumCircuit(2)
circuit.h(0)
circuit.cx(0, 1)
trace = trace_circuit(circuit)
last = experiment(trace, probability=0.1, shots=1024, seed=42, wire=0)[-1]
print(last.counts, last.post_probabilities)
job = submit_sampler(trace, StatevectorSampler(seed=17), shots=1024)
print(job_counts(job))
~~~

The sampler runs the original ideal circuit with terminal measurements. The independent Pauli channel belongs to `experiment`. [jobs.py](../backend/qscope/jobs.py) can also prepare a prefix with `measured_circuit(trace, step=2)`. The returned circuit uses the standard `meas` register.

For hardware, supply your own configured V2 sampler and its matching backend to `submit_sampler(trace, sampler, backend=backend, shots=1024)`. This transpiles for that backend and submits one job immediately. Check provider access and costs before calling it. Retain the returned job to check status, then call `job_counts(job)` to wait for the result. QScope stores no provider credentials. See [IBM’s guide to primitive inputs and outputs](https://quantum.cloud.ibm.com/docs/en/qiskit/primitive-input-output) for the sampler result format.

The automated test transpiles against a generic three-qubit target and executes with a local statevector sampler. It does not submit a physical QPU job. The [VS Code extension](../integrations/vscode/README.md) uses the ideal trace endpoint on loopback and never submits jobs.
