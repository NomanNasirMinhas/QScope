"""Compare the real TypeScript inspector with Qiskit on seeded complex pure states.

Run from an environment with Qiskit and NumPy installed. Node must support
native type stripping for .ts modules (tested with Node 26).
"""

import json
import subprocess
from pathlib import Path

import numpy as np
from qiskit.quantum_info import (
    Pauli,
    entropy,
    partial_trace,
    purity,
    random_statevector,
)

ROOT = Path(__file__).resolve().parents[1]
SAMPLES_PER_WIDTH = 20
ATOL = 1e-12

# Execute the shipped reduction code directly. All test data passes through stdin.
INSPECT = """
import { readFileSync } from 'node:fs'
import { reduceQubit } from './frontend/src/qubit.ts'

const cases = JSON.parse(readFileSync(0, 'utf-8'))
const states = cases.map(([values, qubit]) => reduceQubit(values, qubit))
process.stdout.write(JSON.stringify(states))
"""


def main():
    cases = []
    expected = []
    for width in range(1, 7):
        for sample in range(SAMPLES_PER_WIDTH):
            vec = random_statevector(2**width, seed=width * 200 + sample)
            amplitudes = [[v.real, v.imag] for v in vec.data]
            for q in range(width):
                reduced = partial_trace(vec, [i for i in range(width) if i != q])
                cases.append([amplitudes, q])
                bloch = [reduced.expectation_value(Pauli(k)).real for k in "XYZ"]
                expected.append(
                    (reduced.data, bloch, purity(reduced).real, entropy(reduced))
                )

    response = subprocess.run(
        ["node", "--input-type=module", "--eval", INSPECT],
        cwd=ROOT,
        input=json.dumps(cases),
        stdout=subprocess.PIPE,
        text=True,
        check=True,
    )
    observed = json.loads(response.stdout)
    errors = []
    for row, (matrix, bloch, p, s) in zip(observed, expected, strict=True):
        entries = np.array(row["matrix"])
        actual = entries[:, :, 0] + 1j * entries[:, :, 1]
        errors.append(
            [
                np.max(np.abs(actual - matrix)),
                np.max(np.abs(np.subtract(row["vector"], bloch))),
                abs(row["purity"] - p),
                abs(row["entropy"] - s),
            ]
        )

    print(
        f"Checked {len(cases)} reductions of {6 * SAMPLES_PER_WIDTH} seeded statevectors"
    )
    maxima = np.max(errors, axis=0)
    for label, error in zip(
        ("matrix", "Bloch vector", "purity", "entropy"), maxima, strict=True
    ):
        print(f"Maximum absolute error for {label}: {error:.3g}")
    if not np.all(maxima < ATOL):
        raise AssertionError(f"At least one error exceeds the {ATOL:g} tolerance")


if __name__ == "__main__":
    main()
