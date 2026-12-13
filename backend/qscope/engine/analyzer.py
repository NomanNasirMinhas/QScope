"""Display phases relative to an occupied basis state."""

from cmath import phase

from .simulator import Snapshot

PHASE_EPSILON = 1e-12


def phase_anchor(*states: Snapshot) -> int | None:
    """Return the first basis index with non-negligible amplitude in every state."""
    for i, values in enumerate(zip(*(s.amplitudes for s in states), strict=True)):
        if all(abs(a) > PHASE_EPSILON for a in values):
            return i
    return None


def relative_phases(state: Snapshot, anchor: int) -> tuple[float | None, ...]:
    """Return radians in [-pi, pi]. Zero amplitudes have no meaningful phase."""
    if not 0 <= anchor < len(state.amplitudes):
        raise ValueError("Phase anchor is outside this state.")
    pivot = state.amplitudes[anchor]
    if abs(pivot) <= PHASE_EPSILON:
        raise ValueError("Choose a nonzero phase anchor.")
    return tuple(
        phase(a * pivot.conjugate()) if abs(a) > PHASE_EPSILON else None
        for a in state.amplitudes
    )
