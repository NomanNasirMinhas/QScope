"""Seeded Z-basis probes of a gate-local Pauli channel.

Each step is a separate experiment stopped at that prefix. Collapse never
changes the input to the next gate. A trajectory fixes one history of errors.
"""

from dataclasses import dataclass
from math import isfinite
from typing import Literal

import numpy as np
from qiskit.circuit.library import XGate, YGate, ZGate
from qiskit.quantum_info import DensityMatrix, Statevector

from .simulator import Trace, standard_operation

Mode = Literal["ensemble", "trajectory"]
Channel = Literal["bit", "phase", "pauli"]
_PAULIS = {"bit": (XGate(),), "phase": (ZGate(),), "pauli": (XGate(), YGate(), ZGate())}


@dataclass(frozen=True, slots=True)
class Probe:
    probabilities: tuple[float, ...]
    counts: tuple[int, ...]
    purity: float
    outcome: str
    outcome_probability: float
    post_probabilities: tuple[float, ...]
    post_purity: float
    errors: tuple[str, ...]


def _integer(value: int, low: int, high: int, name: str) -> None:
    if type(value) is not int or not low <= value <= high:
        raise ValueError(f"{name} must be an integer from {low} to {high}.")


def _probe(state, wire, shots, outcomes, sampling, errors) -> Probe:
    rho = DensityMatrix(state).data
    # Clip tiny negative diagonal entries due to floating point roundoff.
    p = np.maximum(rho.diagonal().real, 0)
    p /= p.sum()
    counts = sampling.multinomial(shots, p)
    index = int(outcomes.choice(len(p), p=p))
    if wire is None:
        outcome = format(index, f"0{state.num_qubits}b")
        keep = np.arange(len(p)) == index
    else:
        outcome = str((index >> wire) & 1)
        keep = ((np.arange(len(p)) >> wire) & 1) == int(outcome)
    weight = float(p[keep].sum())
    # Lüders rule P rho P / Tr(P rho). Retain coherences within the outcome.
    projected = rho[np.ix_(keep, keep)] / weight
    return Probe(
        tuple(p.tolist()),
        tuple(counts.tolist()),
        float(np.vdot(rho, rho).real),
        outcome,
        weight,
        tuple(np.where(keep, p / weight, 0).tolist()),
        float(np.vdot(projected, projected).real),
        tuple(errors),
    )


def experiment(
    trace: Trace,
    *,
    mode: Mode = "ensemble",
    channel: Channel = "bit",
    probability: float = 0,
    shots: int = 1024,
    seed: int = 42,
    wire: int | None = None,
) -> tuple[Probe, ...]:
    """Probe each prefix. The shot histogram always measures the full register.

    In trajectory mode the shots are conditional on the sampled Pauli history.
    Set wire to measure just that qubit for the single collapse demonstration.
    """
    _integer(shots, 1, 100_000, "Shots")
    _integer(seed, 0, 2**32 - 1, "Seed")
    if wire is not None:
        _integer(wire, 0, trace.num_qubits - 1, "Wire")
    if mode not in ("ensemble", "trajectory") or channel not in _PAULIS:
        raise ValueError("Unknown evolution mode or noise channel.")
    if (
        type(probability) not in (float, int)
        or not 0 <= probability <= 1
        or not isfinite(probability)
    ):
        raise ValueError("Error probability must be between 0 and 1.")
    # Changing the shot count or measured qubit must not resample gate errors.
    faults, outcomes, sampling = (
        np.random.Generator(np.random.PCG64(s)) for s in np.random.SeedSequence(seed).spawn(3)
    )
    state = Statevector(np.asarray(trace.snapshots[0].amplitudes))
    if mode == "ensemble":
        state = DensityMatrix(state)
    records = [_probe(state, wire, shots, outcomes, sampling, ())]
    choices = _PAULIS[channel]
    for snapshot in trace.snapshots[1:]:
        gate = snapshot.gate
        assert gate is not None
        state = state.evolve(standard_operation(gate), qargs=list(gate.qubits))
        errors = []
        for q in gate.qubits:
            if probability == 0:
                continue
            if mode == "trajectory":
                if faults.random() < probability:
                    op = choices[faults.integers(len(choices))]
                    state = state.evolve(op, qargs=[q])
                    errors.append(f"{op.name.upper()} q{q}")
            else:
                # Apply the independent local channel sequentially to each operand.
                updated = (1 - probability) * state.data
                for op in choices:
                    updated += (probability / len(choices)) * state.evolve(op, qargs=[q]).data
                state = DensityMatrix(updated)
        records.append(_probe(state, wire, shots, outcomes, sampling, errors))
    return tuple(records)
