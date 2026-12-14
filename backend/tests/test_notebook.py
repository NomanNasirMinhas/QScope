"""Run the checked-in tutorial cells in order, without a notebook server."""

import json
from pathlib import Path


def test_noisy_bell_notebook():
    path = Path(__file__).resolve().parents[2] / "examples" / "noisy_bell.ipynb"
    notebook = json.loads(path.read_text(encoding="utf-8"))
    namespace = {}
    for cell in notebook["cells"]:
        if cell["cell_type"] == "code":
            code = compile("".join(cell["source"]), f"{path.name}#{cell['id']}", "exec")
            exec(code, namespace)
    assert namespace["result"].counts == (445, 67, 81, 431)
