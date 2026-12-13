from math import pi
from pathlib import Path

import pytest

from qscope import compare_traces, trace_qasm
from qscope.engine.simulator import GATE_NAMES

EXAMPLES = Path(__file__).resolve().parents[2] / "examples"
HEADER = 'OPENQASM 2.0;\ninclude "qelib1.inc";\nqreg q[2];\n'


def example(filename):
    return trace_qasm((EXAMPLES / filename).read_text(encoding="utf-8"))


def test_order_operands_and_lines():
    result = trace_qasm(HEADER + "\n// comment\nh q[1]; // H\ncx q[1],q[0];")
    assert result.snapshots[1].gate.line == 6
    assert result.snapshots[2].gate.line == 7
    assert result.snapshots[2].gate.qubits == (1, 0)


def test_all_gates():
    source = (
        HEADER
        + """id q[1];
h q[0];
x q[1];
y q[1];
z q[1];
s q[0];
t q[1];
rx(-3*pi/4) q[0];
ry(0.123) q[0];
rz(pi/2) q[1];
cx q[1],q[0];
cz q[1],q[0];
swap q[0],q[1];"""
    )
    steps = trace_qasm(source).snapshots[1:]
    assert tuple(s.gate.name for s in steps) == GATE_NAMES
    assert steps[7].gate.params == pytest.approx([-3 * pi / 4])
    assert steps[8].gate.params == pytest.approx([0.123])
    assert steps[9].gate.params == pytest.approx([pi / 2])


def test_examples():
    ghz = example("ghz.qasm")
    assert ghz.snapshots[-1].probabilities == pytest.approx([0.5, 0, 0, 0, 0, 0, 0, 0.5])
    cx = compare_traces(example("bell.qasm"), example("reversed_cnot.qasm"))
    assert cx.first_state_step == cx.first_probability_step == 2
    phase = compare_traces(example("reference.qasm"), example("phase_error.qasm"))
    assert (phase.first_state_step, phase.first_probability_step) == (3, 5)


@pytest.mark.parametrize(
    "line",
    [
        "measure q[0] -> c[0];",
        "reset q[0];",
        "barrier q;",
        "h q;",
        "x q[0]; y q[1];",
        "cx q[0], q[0];",
        "cx q[1];",
        "h q[0],q[1];",
        "h q[2];",
        "ry(theta) q[0];",
        "rz(pi/0) q[1];",
        "rx(1e9999) q[0];",
        "rx q[0];",
        "z(0) q[1];",
        "qreg q[2];",
        'include "extra.inc";',
        "x q[0]",
    ],
)
def test_reject_bad_instruction_on_original_line(line):
    with pytest.raises(ValueError, match="Line 6"):
        trace_qasm(HEADER + "\n// test\n" + line)


@pytest.mark.parametrize(
    "source",
    [
        "",
        HEADER.replace("2.0", "3.0"),
        HEADER.replace("qelib1.inc", "other.inc"),
        HEADER.replace("q[2]", "q[1000000000]"),
        HEADER.replace("q[2]", "q[7]"),
        HEADER.replace("q[2]", "q[0]"),
        HEADER + "h q[0];\n" * 61,
        HEADER + "//" + "x" * 16384,
    ],
)
def test_reject_source_outside_limits(source):
    with pytest.raises(ValueError):
        trace_qasm(source)
