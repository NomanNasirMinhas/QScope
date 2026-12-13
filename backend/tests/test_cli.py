import sys
from pathlib import Path

import pytest

from qscope.cli import main

EXAMPLES = Path(__file__).resolve().parents[2] / "examples"


def test_interactive_session(monkeypatch, capsys):
    monkeypatch.chdir(EXAMPLES)
    monkeypatch.setattr(
        sys, "argv", ["qscope", "phase_error.qasm", "--reference", "reference.qasm", "-i"]
    )
    commands = iter(["n", "b", "s", "p", "4", "q"])
    monkeypatch.setattr("builtins.input", lambda prompt: next(commands))
    assert main() == 0
    output = capsys.readouterr().out
    assert "First state difference: step 3" in output
    assert "First probability difference: step 5" in output
    assert "No shared nonzero amplitude" in output
    positions = [line.split()[1] for line in output.splitlines() if line.startswith("Step ")]
    assert positions[1:] == ["0/5", "1/5", "0/5", "3/5", "5/5", "4/5"]


def test_single_run(monkeypatch, capsys):
    monkeypatch.chdir(EXAMPLES)
    monkeypatch.setattr(sys, "argv", ["qscope", "bell.qasm", "--step", "0"])
    assert main() == 0
    output = capsys.readouterr().out
    assert "Step 0/2" in output and "100.000000%" in output


@pytest.mark.parametrize("args", [["ghz.qasm", "--step", "-1"], ["missing.qasm"]])
def test_cli_errors(monkeypatch, capsys, args):
    monkeypatch.chdir(EXAMPLES)
    monkeypatch.setattr(sys, "argv", ["qscope", *args])
    with pytest.raises(SystemExit) as exc:
        main()
    assert exc.value.code == 2
    assert "error:" in capsys.readouterr().err
