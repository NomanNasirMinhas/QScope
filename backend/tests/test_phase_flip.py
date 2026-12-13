from math import sqrt

import pytest
from qiskit import QuantumCircuit

from qscope import compare_traces, trace_circuit


def bell_experiment(*, flip: bool):
    circuit = QuantumCircuit(2)
    circuit.h(0)
    circuit.cx(0, 1)
    if flip:
        circuit.z(0)
    else:
        circuit.id(0)
    circuit.h(0)
    circuit.h(1)
    return trace_circuit(circuit)


def test_hidden_phase_flip():
    reference = bell_experiment(flip=False)
    working = bell_experiment(flip=True)
    delta = compare_traces(reference, working)

    assert len(working.snapshots) == 6  # Gate count plus the initial state
    a = 1 / sqrt(2)
    assert working.snapshots[1].amplitudes == pytest.approx([a, a, 0, 0])
    assert working.snapshots[2].amplitudes == pytest.approx([a, 0, 0, a])
    assert working.snapshots[3].amplitudes == pytest.approx([a, 0, 0, -a])
    assert working.snapshots[4].probabilities == pytest.approx([0.25] * 4)
    assert working.snapshots[5].probabilities == pytest.approx([0, 0.5, 0.5, 0])
    assert reference.snapshots[5].probabilities == pytest.approx([0.5, 0, 0, 0.5])
    assert delta.first_state_step == 3
    assert delta.first_probability_step == 5
    assert [s.fidelity for s in delta.steps] == pytest.approx([1, 1, 1, 0, 0, 0])
    assert [s.distance for s in delta.steps] == pytest.approx([0, 0, 0, 0, 0, 1])
