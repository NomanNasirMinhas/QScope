"""Explicit, provider-independent SamplerV2 bridge. No credentials in QScope."""

from qiskit import QuantumCircuit, transpile

from .engine.simulator import Trace, standard_operation


def measured_circuit(trace: Trace, *, step: int | None = None) -> QuantumCircuit:
    """Build a requested prefix with an explicit terminal register named meas."""
    if step is None:
        step = len(trace.snapshots) - 1
    if type(step) is not int or not 0 <= step < len(trace.snapshots):
        raise ValueError("Step must be a valid snapshot index.")
    circuit = QuantumCircuit(trace.num_qubits)
    for snapshot in trace.snapshots[1 : step + 1]:
        gate = snapshot.gate
        assert gate is not None
        circuit.append(standard_operation(gate), gate.qubits)
    circuit.measure_all()
    return circuit


def submit_sampler(trace: Trace, sampler, *, backend=None, step=None, shots=1024):
    """Submit once to a caller-supplied sampler. A remote provider may charge for this."""
    if type(shots) is not int or not 1 <= shots <= 100_000:
        raise ValueError("Shots must be an integer from 1 to 100000.")
    circuit = measured_circuit(trace, step=step)
    if backend is not None:
        circuit = transpile(circuit, backend=backend, optimization_level=1, seed_transpiler=42)
    return sampler.run([circuit], shots=shots)


def job_counts(job) -> dict[str, int]:
    """Wait for the first SamplerV2 result and read its meas register."""
    return job.result()[0].data.meas.get_counts()
