"""Prompt files for Lab roleplays.

A roleplay keeps its prompts as files in its own package (they are part of the
roleplay's code, versioned and reviewed with it). Placeholders are written
``{{name}}`` so JSON examples in a prompt need no escaping. Rendering is
strict: a missing value or a placeholder left over is an error, caught by the
roleplay's own tests rather than heard by a learner.
"""

from __future__ import annotations

import re
from pathlib import Path
from typing import Union

PLACEHOLDER = re.compile(r"\{\{\s*([a-z_][a-z0-9_]*)\s*\}\}")


def load_text(package_file: Union[str, Path], relative: str) -> str:
    """The text of ``relative``, next to the module at ``package_file``."""
    return (Path(package_file).resolve().parent / relative).read_text(encoding="utf-8")


def placeholders(template: str) -> set[str]:
    return set(PLACEHOLDER.findall(template))


def render(template: str, **values: object) -> str:
    missing = placeholders(template) - set(values)
    if missing:
        raise KeyError(f"no value for {sorted(missing)}")
    return PLACEHOLDER.sub(lambda m: str(values[m.group(1)]), template)
