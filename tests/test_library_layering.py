"""The library (``src/homebox_companion``) is reusable: ``server/`` depends on it, never the other way.

AGENTS.md, Architecture Principles. What the library needs from the server (the item state
service for the chat tools) is handed to it (``ToolExecutor(..., item_states=...)``).
"""

from __future__ import annotations

import ast
from pathlib import Path

LIBRARY = Path(__file__).resolve().parents[1] / "src" / "homebox_companion"
FORBIDDEN = ("server", "fastapi", "starlette")


def _imported_modules(path: Path) -> set[str]:
    modules: set[str] = set()
    for node in ast.walk(ast.parse(path.read_text(), filename=str(path))):
        if isinstance(node, ast.Import):
            modules.update(alias.name for alias in node.names)
        elif isinstance(node, ast.ImportFrom) and node.level == 0 and node.module:
            modules.add(node.module)
    return modules


def test_the_library_imports_nothing_from_the_server_or_the_web_framework() -> None:
    offenders = {
        f"{path.relative_to(LIBRARY)}: {module}"
        for path in LIBRARY.rglob("*.py")
        for module in _imported_modules(path)
        if module.split(".")[0] in FORBIDDEN
    }

    assert not offenders, sorted(offenders)
