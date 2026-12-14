"""A trace records the state after every gate, including step zero."""

from dataclasses import dataclass
from math import isfinite

import numpy as np
from qiskit import QuantumCircuit
from qiskit.circuit.library import get_standard_gate_name_mapping
from qiskit.quantum_info import Statevector

MAX_QUBITS = 6
MAX_GATES = 60
GATE_NAMES = ("id", "h", "x", "y", "z", "s", "t", "rx", "ry", "rz", "cx", "cz", "swap")
_STANDARD_GATES = get_standard_gate_name_mapping()


@dataclass(frozen=True, slots=True)
class Gate:
    name: str
    qubits: tuple[int, ...]
    params: tuple[float, ...]
    line: int | None = None


@dataclass(frozen=True, slots=True)
class Snapshot:
    gate: Gate | None  # None denotes the initial state.
    amplitudes: tuple[complex, ...]

    @property
    def probabilities(self) -> tuple[float, ...]:
        """Born's rule in the computational basis."""
        return tuple(abs(a) ** 2 for a in self.amplitudes)


@dataclass(frozen=True, slots=True)
class Trace:
    num_qubits: int
    snapshots: tuple[Snapshot, ...]


def standard_operation(gate: Gate):
    """Rebuild only canonical operations from validated trace metadata."""
    if gate.name not in GATE_NAMES:
        raise ValueError("Unknown operation.")
    return _STANDARD_GATES[gate.name].base_class(*gate.params)


def _snapshot(gate: Gate | None, state: Statevector) -> Snapshot:
    # Copy the values into an immutable tuple. Later gates cannot change history.
    return Snapshot(gate, tuple(state.data.tolist()))


def trace_circuit(
    circuit: QuantumCircuit, *, source_lines: tuple[int, ...] | None = None
) -> Trace:
    """Trace a small, bound unitary circuit starting in the all-zero state."""
    n = circuit.num_qubits
    if not 1 <= n <= MAX_QUBITS:
        raise ValueError(f"Expected 1 to {MAX_QUBITS} qubits, got {n}.")
    if len(circuit.data) > MAX_GATES:
        raise ValueError(f"At most {MAX_GATES} gates are supported.")
    if source_lines is not None and len(source_lines) != len(circuit.data):
        raise ValueError("Provide one source line per gate.")
    if circuit.num_parameters:
        raise ValueError("Bind all circuit parameters before tracing.")
    phase = float(circuit.global_phase)
    if not isfinite(phase):
        raise ValueError("Global phase must be finite.")

    # Preserve a circuit-wide phase for exact agreement with Qiskit's amplitudes.
    state = Statevector.from_label("0" * n) * np.exp(1j * phase)
    history = [_snapshot(None, state)]
    for index, item in enumerate(circuit.data):
        op = item.operation
        if (
            op.name not in GATE_NAMES
            or op.base_class is not _STANDARD_GATES[op.name].base_class
        ):
            raise ValueError(f"Unsupported operation '{op.name}' at step {index + 1}.")
        params = tuple(float(value) for value in op.params)
        if not all(isfinite(value) for value in params):
            raise ValueError(f"Non-finite angle at step {index + 1}.")
        qubits = tuple(circuit.find_bit(bit).index for bit in item.qubits)
        line = source_lines[index] if source_lines is not None else None
        gate = Gate(op.name, qubits, params, line)

        # Apply U_k to the specified wires, preserving control/target order.
        state = state.evolve(op, qargs=list(qubits))
        history.append(_snapshot(gate, state))
    return Trace(n, tuple(history))
