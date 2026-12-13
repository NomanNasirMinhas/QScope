"""Time two six-qubit traces and their comparison without file or network I/O."""

from platform import platform, python_version
from statistics import median, quantiles
from timeit import repeat

import numpy
import qiskit
from qscope import compare_traces, trace_qasm

HEADER = 'OPENQASM 2.0;\ninclude "qelib1.inc";\nqreg q[6];\n'
LAYER = """h q[0];
cx q[0],q[1];
cx q[1],q[2];
cx q[2],q[3];
cx q[3],q[4];
cx q[4],q[5];
rz(pi/4) q[0];
ry(pi/3) q[2];
rx(pi/2) q[5];
swap q[1],q[4];
"""
REFERENCE = HEADER + LAYER * 6
WORKING = REFERENCE.replace("rz(pi/4)", "rz(-pi/4)", 1)


def run():
    return compare_traces(trace_qasm(REFERENCE), trace_qasm(WORKING))


if __name__ == "__main__":
    assert run().first_state_step == 7
    times = [t * 1000 for t in repeat(run, number=1, repeat=100)]
    p95 = quantiles(times, n=100, method="inclusive")[94]
    print(platform(), "Python", python_version())
    print("Qiskit", qiskit.__version__, "NumPy", numpy.__version__)
    print("100 warm runs, two 6-qubit, 60-gate QASM inputs per run")
    print(f"Median {median(times):.2f} ms, p95 {p95:.2f} ms")
