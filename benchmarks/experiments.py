"""Time QScope at its size limit, without disk, HTTP or browser overhead."""

from platform import machine, python_version, system
from statistics import median, quantiles
from time import perf_counter
from timeit import repeat

import numpy
import qiskit
from compare import WORKING
from qscope import experiment, trace_qasm


def run():
    trace = trace_qasm(WORKING)
    return experiment(trace, shots=100_000, channel="pauli", probability=0.1, seed=42)


if __name__ == "__main__":
    start = perf_counter()
    output = run()
    first = 1000 * (perf_counter() - start)
    assert len(output) == 61 and len(output[-1].counts) == 64
    assert all(sum(step.counts) == 100_000 for step in output)
    times = [s * 1000 for s in repeat(run, number=1, repeat=100)]
    p95 = quantiles(times, n=100, method="inclusive")[94]
    print(system(), machine(), "Python", python_version())
    print("Qiskit", qiskit.__version__, "NumPy", numpy.__version__)
    print("6 qubits, 60 gates, 100000 shots per step, 10% random Pauli errors")
    print(f"First call after imports {first:.2f} ms")
    print(f"100 warm runs, median {median(times):.2f} ms, p95 {p95:.2f} ms")
