"""Read a bounded subset of OpenQASM 2 and preserve original line numbers."""

import re

from qiskit import qasm2

from .simulator import GATE_NAMES, MAX_GATES, MAX_QUBITS, Trace, trace_circuit

MAX_SOURCE_BYTES = 16 * 1024
_INDEX = r"(0|[1-9][0-9]{0,2})"
_REGISTER = re.compile(rf"qreg\s+q\s*\[\s*{_INDEX}\s*\]\s*;")
_WIRE = rf"q\s*\[\s*{_INDEX}\s*\]"
_GATE = re.compile(rf"([a-z]+)(?:\s*\(([^()]*)\))?\s+{_WIRE}(?:\s*,\s*{_WIRE})?\s*;")
_NUMBER = r"(?:0|[1-9][0-9]{0,15})(?:\.[0-9]{1,16})?"
_ANGLE = re.compile(
    rf"-?\s*(?:{_NUMBER}|(?:{_NUMBER}\s*\*\s*)?pi(?:\s*/\s*[1-9][0-9]{{0,15}})?)"
)
# Qiskit's strict default translates id to U(0,0,0) and omits swap.
_CUSTOM = tuple(
    gate for gate in qasm2.LEGACY_CUSTOM_INSTRUCTIONS if gate.name in ("id", "swap")
)


class QasmInputError(ValueError):
    """Keep structured details for editors and a readable message for the CLI."""

    def __init__(self, message: str, line: int | None = None, *, code: str = "invalid_qasm"):
        self.line = line
        self.code = code
        self.message = message
        super().__init__(f"Line {line}: {message}" if line is not None else message)


def _check_gate(text: str, line: int, width: int) -> None:
    if text.startswith("measure"):
        raise QasmInputError("Remove measurement to see pre-measurement probabilities.", line)
    match = _GATE.fullmatch(text)
    if not match:
        raise QasmInputError("Expected one indexed gate, for example h q[0];", line)
    name, angle, first, second = match.groups()
    if name not in GATE_NAMES:
        raise QasmInputError(f"Unsupported gate '{name}'.", line, code="unsupported_gate")
    if name in ("rx", "ry", "rz"):
        if angle is None or not _ANGLE.fullmatch(angle.strip()):
            raise QasmInputError("Expected an angle like 0.5, pi/2 or -3*pi/4.", line)
    elif angle is not None:
        raise QasmInputError(f"{name} takes no angles.", line)
    arity = 2 if name in ("cx", "cz", "swap") else 1
    if (second is not None) != (arity == 2) or first == second:
        raise QasmInputError(f"{name} needs {arity} distinct qubit(s).", line)
    if int(first) >= width or (second is not None and int(second) >= width):
        raise QasmInputError(f"Qubit index outside 0..{width - 1}.", line)


def trace_qasm(source: str) -> Trace:
    """Validate before allocating a register. Never read user-specified include files."""
    try:
        size = len(source.encode("utf-8"))
    except UnicodeEncodeError as exc:
        raise QasmInputError("Use valid UTF-8 text.") from exc
    if size > MAX_SOURCE_BYTES:
        raise QasmInputError("Source exceeds 16 KiB.", code="source_too_large")
    # Strip comments while preserving blank lines for the editor.
    lines = [s.partition("//")[0].strip() for s in source.splitlines()]
    statements = [(i, s) for i, s in enumerate(lines, start=1) if s]
    if len(statements) < 3:
        raise QasmInputError("Expected OPENQASM 2.0, qelib1.inc and one qreg declaration.")
    for (line, text), expected in zip(
        statements[:2], ("OPENQASM 2.0;", 'include "qelib1.inc";'), strict=True
    ):
        if text != expected:
            raise QasmInputError(f"Expected {expected}", line)
    line, text = statements[2]
    register = _REGISTER.fullmatch(text)
    if not register or not 1 <= int(register[1]) <= MAX_QUBITS:
        raise QasmInputError(f"Declare qreg q[n]; with 1 to {MAX_QUBITS} qubits.", line)
    if len(statements) - 3 > MAX_GATES:
        raise QasmInputError(
            f"At most {MAX_GATES} gates are supported.",
            statements[3 + MAX_GATES][0],
            code="too_many_gates",
        )

    source_lines = []
    for line, text in statements[3:]:
        _check_gate(text, line, int(register[1]))
        source_lines.append(line)
    try:
        circuit = qasm2.loads(
            "\n".join(lines), include_path=(), strict=True, custom_instructions=_CUSTOM
        )
    except qasm2.QASM2ParseError as exc:
        raise QasmInputError(f"Invalid OpenQASM 2: {exc}") from exc
    return trace_circuit(circuit, source_lines=tuple(source_lines))
