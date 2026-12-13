# QScope · Inspect one qubit at a time

[Open the interactive qubit tour](http://127.0.0.1:5173/#qubit-tour) with the local services running. In an existing workspace, choose **Examples → qubit_tour.qasm**. Click a wire label to inspect that qubit, or switch between **Statevector** and **Qubits** above the circuit.

## 1. Watch the vector leave the surface

The tour opens after the fourth gate. Select **2 RZ**, **3 CX** and **4 CX** on the entropy chart. Keep q0 selected.

| Step | Bloch vector of q0 | Purity | Entropy in bits |
| --- | --- | ---: | ---: |
| 0 · Input | (0, 0, 1) | 1 | 0 |
| 1 · RY(π/3) | (0.8660, 0, 0.5) | 1 | 0 |
| 2 · RZ(−π/4) | (0.6124, −0.6124, 0.5) | 1 | 0 |
| 3 · CX | (0, 0, 0.5) | 0.625 | 0.8113 |
| 4 · CX | (0.6124, −0.6124, 0.5) | 1 | 0 |

The striking part is what stays constant. From step 1 onward, q0 has a 75% chance of reading zero and a 25% chance of reading one. Yet q0 becomes entangled at step 3. The two diagonal entries alone would miss this change.

Drag the sphere to rotate the camera. With the sphere focused, the arrow keys rotate and Home resets the view. The underlying state and the circuit step stay fixed. A tilted vector can look short in projection. **Vector length** reports its actual 3D length.

## 2. From a statevector to a 2×2 matrix

Read `frontend/src/qubit.ts` first. The API returns the joint state of the register as complex amplitudes. The inspector needs the statistics of one wire for any measurement basis. The reduced density matrix contains that information.

Write the state as a sum over strings `e` of all the *other* qubits. For a fixed string, call the amplitudes with the selected bit equal to zero and one `αₑ` and `βₑ`. Add the following matrix once for each string.

~~~text
         ┌ |αₑ|²       αₑ βₑ* ┐
ρq = Σₑ  │                    │
         └ βₑ αₑ*      |βₑ|²  ┘
~~~

The star means complex conjugation. This is the [partial trace over the other qubits](https://quantum.cloud.ibm.com/learning/en/courses/general-formulation-of-quantum-information/density-matrices/multiple-systems). The loop computes the four entries directly. For n qubits, it processes 2ⁿ⁻¹ pairs with constant extra storage per snapshot.

~~~ts
const mask = 1 << qubit
for (let i = 0; i < amplitudes.length; i++) {
  if (i & mask) continue
  const [a, b] = amplitudes[i]
  const [c, d] = amplitudes[i | mask]
  p0 += a * a + b * b
  p1 += c * c + d * d
  re += a * c + b * d
  im += b * c - a * d
}
~~~

Qiskit places q0 in the rightmost bit. For q0 in a two-qubit register, the pairs of indices are (0, 1) and (2, 3). For q1, they are (0, 2) and (1, 3). The mask skips indices whose selected bit is already one, so every pair contributes once.

With `α = a + ib` and `β = c + id`, expand `αβ* = (ac + bd) + i(bc − ad)`. This explains the two signs in the code. The other off-diagonal entry is its complex conjugate. The implementation divides the result by the accumulated trace to absorb roundoff.

### What the tour is doing

At step 2 the register is `α|00⟩ + β|01⟩`, up to a global phase, where `α = √3/2` and `β = e^(−iπ/4)/2`. Both amplitudes share the same value of q1. Their product survives in q0’s reduced matrix.

~~~text
                 ┌ 0.7500            0.3062 + 0.3062i ┐
Before CX   ρ₀ ≈ └ 0.3062 − 0.3062i  0.2500           ┘

                 ┌ 0.7500            0                ┐
After CX    ρ₀ = └ 0                 0.2500           ┘
~~~

At step 3, CX maps the second component to `|11⟩`. The two nonzero amplitudes now belong to different q1 groups. Every product `αₑβₑ*` vanishes. The full register is still pure, and another CX reverses the operation. This is why the off-diagonal entries return at step 4.

## 3. Draw the state and calculate entanglement

A [qubit’s Bloch representation](https://quantum.cloud.ibm.com/learning/en/courses/general-formulation-of-quantum-information/density-matrices/bloch-sphere) expresses its density matrix as `ρ = (I + xX + yY + zZ)/2`. Reading off the entries gives the lines used by `reduceQubit`.

~~~text
x = 2 Re(ρ₀₁)            y = −2 Im(ρ₀₁)            z = ρ₀₀ − ρ₁₁
r = √(x² + y² + z²)      purity = Tr(ρ²) = (1 + r²) / 2
λ± = (1 ± r) / 2         S = −Σ λ log₂ λ
~~~

The minus sign for y is important. Apply H and then S to a qubit initialized in zero. You should get `(0, 1, 0)`. The unit tests check both imaginary poles.

At step 3, `r = 0.5`. The eigenvalues are 0.75 and 0.25, so purity is `0.75² + 0.25² = 0.625`. Substitution in the entropy formula gives approximately 0.8113 bits. At a pure state one eigenvalue is zero. The code uses the limiting value `0 log₂ 0 = 0`.

**What “entangled” means here.** QScope simulates a pure global state. In its Schmidt decomposition across the chosen qubit and everything else, the squared Schmidt coefficients are the eigenvalues of the reduced state. A lone nonzero coefficient means the state factors across this split. With two nonzero coefficients the selected qubit is entangled with the rest. QScope uses `1 − purity > 10⁻⁹` as a numerical threshold. It can miss weaker entanglement below that threshold.

For three or more qubits, this indicator does not identify a particular partner. A GHZ state makes every individual qubit maximally mixed. A future noisy simulator would need different logic because local mixedness alone cannot certify entanglement for a mixed global state.

## 4. Follow the React data flow

| File | What to read |
| --- | --- |
| `frontend/src/App.tsx` | The selected view, wire and shared step. A narrower rerun falls back to q0 if the selected wire no longer exists. |
| `frontend/src/Circuit.tsx` | Wire labels are buttons. Selecting one opens the corresponding qubit while preserving the gate index. |
| `frontend/src/QubitInspector.tsx` | A memoized array of reductions for the selected wire and run. The chart and matrix use the same snapshots. Selecting a chart point calls the existing `move` handler. |
| `frontend/src/BlochSphere.tsx` | The camera projects 3D axes, circles and the vector into SVG. Depth determines which grid arcs are dashed. A center point represents a maximally mixed qubit. |
| `frontend/src/qubit.ts` | The numerical work, independent of React. It reads the raw amplitudes already returned by `POST /api/trace`. |
| `frontend/src/qubit.test.ts` and `frontend/tests/live-api.test.ts` | Analytic cases and full requests through Vite to FastAPI. |

The standard debugger still opens in the statevector view. The links `/#qubit-tour` and `/#qubits` select an initial view on page load. They do not store your edits. A reference is available in the inspector when the circuits have matching widths and gate counts. The circuit diagram always shows the working source. The run selector changes the sphere, matrix and entropy history.

## 5. Compare local and joint differences

Open **phase_error.qasm** and select **Qubits** at step 3. Switch between **Working** and **Reference**. Each selected qubit shows `I/2`, a point at the center, purity 0.5 and entropy 1 bit. In **Statevector**, the sign of the `|11⟩` amplitude changes. These two orthogonal Bell states have identical single-qubit statistics. You need information about their correlations to distinguish them.

Try **reversed_cnot.qasm** next. The working q0 is pure and the reference q0 is maximally mixed. The local trace distance is half the Euclidean separation of their Bloch vectors, here `½ × 1 = 0.5`. A local match concerns only the selected qubit. QScope keeps the server’s joint-state comparison independent.

## 6. Reproduce the numerical check

With the Python environment installed and a Node version that runs TypeScript directly, run from the project root.

~~~powershell
.\.venv\Scripts\python.exe benchmarks/validate_qubits.py
~~~

The script generates 20 seeded random **statevectors** at each width from one through six qubits. It compares every wire with Qiskit’s `partial_trace`, Pauli expectations, purity and entropy. That gives 420 reductions of 120 vectors. It invokes the actual TypeScript function through Node and fails if any absolute error reaches 10⁻¹². The largest observed error on the development machine was about 6.06 × 10⁻¹⁵.

For frontend unit tests, run `npm.cmd test` in `frontend`. With both local services running, use `npm.cmd run test:live` in the same directory. The live examples cover the preparation, entangling gate and reversal described above.
