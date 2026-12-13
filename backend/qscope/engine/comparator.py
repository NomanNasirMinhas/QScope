"""Find the first physical and computational-basis differences independently."""

from dataclasses import dataclass
from math import isfinite

import numpy as np

from .simulator import Trace


class AlignmentError(ValueError):
    """Both traces are usable but their steps cannot be paired."""


@dataclass(frozen=True, slots=True)
class StepMetrics:
    fidelity: float
    distance: float  # Total variation distance between measurement distributions.


@dataclass(frozen=True, slots=True)
class Comparison:
    steps: tuple[StepMetrics, ...]
    first_state_step: int | None
    first_probability_step: int | None


def compare_traces(reference: Trace, working: Trace, *, tolerance: float = 1e-9) -> Comparison:
    """Compare aligned traces on this input, without claiming circuit equivalence."""
    if reference.num_qubits != working.num_qubits:
        raise AlignmentError("Reference and working traces must have the same qubit count.")
    if len(reference.snapshots) != len(working.snapshots):
        raise AlignmentError(
            "Align gate counts first. Use an id gate to reserve an empty step."
        )
    if not isfinite(tolerance) or not 0 <= tolerance < 1:
        raise ValueError("Tolerance must be finite and in [0, 1).")

    steps = []
    first_state = first_probability = None
    for k, (a, b) in enumerate(zip(reference.snapshots, working.snapshots, strict=True)):
        # vdot conjugates the left input. A global phase cancels when we square.
        overlap = np.vdot(a.amplitudes, b.amplitudes)
        fidelity = min(1.0, float(abs(overlap) ** 2))
        differences = np.subtract(a.probabilities, b.probabilities)
        distance = min(1.0, float(np.sum(np.abs(differences))) / 2)
        steps.append(StepMetrics(fidelity, distance))
        if first_state is None and 1 - fidelity > tolerance:
            first_state = k
        if first_probability is None and distance > tolerance:
            first_probability = k

    return Comparison(tuple(steps), first_state, first_probability)
