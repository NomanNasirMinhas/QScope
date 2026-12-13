"""Terminal debugger. All navigation reads snapshots from one simulation."""

import argparse
from pathlib import Path

from .engine.analyzer import phase_anchor, relative_phases
from .engine.comparator import Comparison, compare_traces
from .engine.parser import MAX_SOURCE_BYTES, trace_qasm
from .engine.simulator import Snapshot, Trace


def _load(path: Path) -> Trace:
    with path.open("rb") as stream:
        data = stream.read(MAX_SOURCE_BYTES + 1)
    if len(data) > MAX_SOURCE_BYTES:
        raise ValueError(f"{path}: source exceeds 16 KiB.")
    try:
        return trace_qasm(data.decode("utf-8-sig"))
    except ValueError as exc:
        raise ValueError(f"{path}: {exc}") from exc


def _label(snapshot: Snapshot) -> str:
    gate = snapshot.gate
    if gate is None:
        return "initial"
    angle = f"({gate.params[0]:.5g})" if gate.params else ""
    wires = ",".join(f"q{q}" for q in gate.qubits)
    return f"{gate.name}{angle} {wires}"


def _summary(working: Trace, comparison: Comparison | None) -> None:
    print(f"QScope | {working.num_qubits} qubit(s) | ideal simulation")
    columns = "  Fidelity    TV distance" if comparison else ""
    print(f"Step  Line  {'Working gate':<24}{columns}")
    for i, snapshot in enumerate(working.snapshots):
        line = snapshot.gate.line if snapshot.gate else "-"
        metrics = ""
        if comparison:
            step = comparison.steps[i]
            metrics = f"  {step.fidelity:8.6f}    {step.distance:.6f}"
        print(f"{i:>4}  {line:>4}  {_label(snapshot):<24}{metrics}".rstrip())
    if comparison:
        for kind, position in [
            ("state", comparison.first_state_step),
            ("probability", comparison.first_probability_step),
        ]:
            jump = "none" if position is None else f"step {position}"
            print(f"First {kind} difference: {jump}")


def _show_state(label: str, state: Snapshot, width: int, shared: int | None) -> None:
    anchor = phase_anchor(state) if shared is None else shared
    assert anchor is not None  # A normalized state always has an occupied basis state.
    phases = relative_phases(state, anchor)
    print(f"{label} | {_label(state)} | phase relative to |{anchor:0{width}b}>")
    print("  Basis               Amplitude        Probability   Phase (rad)")
    for i, a in enumerate(state.amplitudes):
        angle = phases[i]
        phase_text = "-" if angle is None else f"{angle:.6f}"
        print(
            f"  {i:0{width}b}".ljust(10)
            + f"{a.real: 11.6f}{a.imag:+10.6f}i"
            + f"{abs(a) ** 2:17.6%}{phase_text:>14}"
        )


def _inspect(working: Trace, reference: Trace | None, index: int) -> None:
    print(f"\nStep {index}/{len(working.snapshots) - 1} | q0 is the rightmost bit")
    state = working.snapshots[index]
    shared = None
    if reference:
        original = reference.snapshots[index]
        shared = phase_anchor(original, state)
        if shared is None:
            print("No shared nonzero amplitude. Each trace has its own phase reference.")
        _show_state("Reference", original, working.num_qubits, shared)
    _show_state("Working", state, working.num_qubits, shared)


def _navigate(working: Trace, reference: Trace | None, comparison: Comparison | None) -> None:
    index = 0
    last = len(working.snapshots) - 1
    jumps = {}
    if comparison:
        jumps = {"s": comparison.first_state_step, "p": comparison.first_probability_step}
    extra = ", [s]tate diff, [p]robability diff" if jumps else ""
    while True:
        _inspect(working, reference, index)
        command = input(f"[n]ext, [b]ack, 0-{last}{extra}, [q]uit > ").strip().lower()
        if command == "q":
            return
        if command in ("", "n"):
            index = min(last, index + 1)
        elif command == "b":
            index = max(0, index - 1)
        elif command in jumps:
            destination = jumps[command]
            if destination is None:
                print("No difference for that metric.")
            else:
                index = destination
        elif command.isdecimal() and len(command) <= 2 and int(command) <= last:
            index = int(command)
        else:
            print("Unknown command or step outside the trace.")


def main() -> int:
    parser = argparse.ArgumentParser(description="Step through an ideal OpenQASM 2 circuit.")
    parser.add_argument("circuit", type=Path, help="working .qasm file")
    parser.add_argument("--reference", type=Path, help="aligned reference .qasm file")
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--step", type=int, help="inspect step N (default: final state)")
    mode.add_argument("-i", "--interactive", action="store_true", help="step through gates")
    args = parser.parse_args()
    try:
        working = _load(args.circuit)
        reference = _load(args.reference) if args.reference else None
        comparison = compare_traces(reference, working) if reference else None
        last = len(working.snapshots) - 1
        index = last if args.step is None else args.step
        if not 0 <= index <= last:
            raise ValueError(f"Step must be between 0 and {last}.")
        _summary(working, comparison)
        if args.interactive:
            _navigate(working, reference, comparison)
        else:
            _inspect(working, reference, index)
    except (ValueError, OSError) as exc:
        parser.error(str(exc))
    except (EOFError, KeyboardInterrupt):
        print()
    return 0
