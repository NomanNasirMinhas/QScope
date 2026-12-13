from dataclasses import FrozenInstanceError
from math import pi
from random import Random

import numpy as np
import pytest
from qiskit import QuantumCircuit
from qiskit.circuit import Gate, Parameter
from qiskit.quantum_info import Statevector

from qscope import compare_traces, phase_anchor, relative_phases, trace_circuit


def test_zero_and_qubit_order():
    circuit = QuantumCircuit(2)
    circuit.x(0)
    start, after = trace_circuit(circuit).snapshots
    assert start.gate is None
    assert start.amplitudes == (1, 0, 0, 0)
    assert after.amplitudes == (0, 1, 0, 0)
    assert after.gate.qubits == (0,)
    assert phase_anchor(start, after) is None


def test_snapshots_cannot_alias_the_circuit():
    circuit = QuantumCircuit(1)
    circuit.h(0)
    circuit.h(0)
    history = trace_circuit(circuit).snapshots
    circuit.clear()
    assert history[1].probabilities == pytest.approx([0.5, 0.5])
    assert history[2].amplitudes == pytest.approx([1, 0])
    with pytest.raises(FrozenInstanceError):
        history[1].gate = None
    with pytest.raises(TypeError):
        history[1].amplitudes[0] = 0j


def test_complex_phase_and_zero_amplitudes():
    circuit = QuantumCircuit(2)
    circuit.h(0)
    circuit.s(0)
    final = trace_circuit(circuit).snapshots[-1]
    assert final.amplitudes[1] == pytest.approx(1j / np.sqrt(2))
    assert phase_anchor(final) == 0
    assert relative_phases(final, 0) == (0, pi / 2, None, None)
    assert relative_phases(final, 1)[0] == pytest.approx(-pi / 2)
    for index in (-1, 2, 4):
        with pytest.raises(ValueError):
            relative_phases(final, index)


def test_global_phase_does_not_count_as_divergence():
    a, b = QuantumCircuit(1), QuantumCircuit(1)
    a.id(0)
    b.rz(pi, 0)
    reference, working = trace_circuit(a), trace_circuit(b)
    assert working.snapshots[1].amplitudes == pytest.approx([-1j, 0])
    result = compare_traces(reference, working)
    assert result.steps[1].fidelity == pytest.approx(1)
    assert result.first_state_step is result.first_probability_step is None


def test_equal_final_states_do_not_erase_earlier_differences():
    a, b = QuantumCircuit(1), QuantumCircuit(1)
    for _ in range(2):
        a.id(0)
        b.x(0)
    result = compare_traces(trace_circuit(a), trace_circuit(b))
    assert result.first_state_step == result.first_probability_step == 1
    assert result.steps[-1].fidelity == pytest.approx(1)


def test_phase_only_difference_and_configurable_tolerance():
    a, b = QuantumCircuit(1), QuantumCircuit(1)
    a.h(0)
    b.h(0)
    a.id(0)
    b.rz(0.001, 0)
    left, right = trace_circuit(a), trace_circuit(b)
    result = compare_traces(left, right)
    assert result.first_state_step == 2
    assert result.first_probability_step is None
    assert compare_traces(left, right, tolerance=1e-5).first_state_step is None
    for bad in (-1, 1, np.nan, np.inf):
        with pytest.raises(ValueError, match="Tolerance"):
            compare_traces(left, right, tolerance=bad)


def test_reject_misaligned_runs():
    a = QuantumCircuit(2)
    original = trace_circuit(a)
    a.x(0)
    with pytest.raises(ValueError, match="gate counts"):
        compare_traces(original, trace_circuit(a))
    with pytest.raises(ValueError, match="qubit count"):
        compare_traces(original, trace_circuit(QuantumCircuit(1)))


@pytest.mark.parametrize("n", range(1, 7))
def test_seeded_circuit_agrees_with_whole_circuit_evolution(n):
    rng = Random(47 + n)
    circuit = QuantumCircuit(n, global_phase=0.34)
    for _ in range(60):
        if n > 1 and rng.random() < 0.35:
            control, target = rng.sample(range(n), 2)
            circuit.cx(control, target)
        else:
            rotation = rng.choice([circuit.rx, circuit.ry, circuit.rz])
            rotation(rng.uniform(-pi, pi), rng.randrange(n))
    history = trace_circuit(circuit).snapshots
    assert len(history) == 61
    for state in history:
        assert sum(state.probabilities) == pytest.approx(1, abs=1e-12)
    expected = Statevector.from_instruction(circuit)
    np.testing.assert_allclose(history[-1].amplitudes, expected.data, atol=1e-12, rtol=0)


def test_reject_invalid_circuits():
    for width in (0, 7):
        with pytest.raises(ValueError, match="qubits"):
            trace_circuit(QuantumCircuit(width))
    circuit = QuantumCircuit(1)
    for _ in range(61):
        circuit.h(0)
    with pytest.raises(ValueError, match="60 gates"):
        trace_circuit(circuit)
    circuit = QuantumCircuit(1)
    circuit.rx(Parameter("theta"), 0)
    with pytest.raises(ValueError, match="Bind"):
        trace_circuit(circuit)
    circuit = QuantumCircuit(1)
    circuit.ry(float("nan"), 0)
    with pytest.raises(ValueError, match="Non-finite"):
        trace_circuit(circuit)


@pytest.mark.parametrize("op", ["measure", "barrier", "reset", "custom"])
def test_reject_non_unitary_and_unsupported_operations(op):
    circuit = QuantumCircuit(1, 1)
    if op == "measure":
        circuit.measure(0, 0)
    elif op == "custom":
        circuit.append(Gate("h", 1, []), [0])  # A familiar name alone is insufficient.
    else:
        getattr(circuit, op)(0)
    with pytest.raises(ValueError, match="Unsupported operation"):
        trace_circuit(circuit)
