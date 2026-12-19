"""What a character's own files must not do to pass its cases.

A character passes its contrast (a good listener hears the secret; a fixer and
a rusher do not) only when good and poor counseling move its feelings
differently. Two shortcuts pass one side and break the other, and builds have
reached for both:

* **starting too close to the secret**: the feeling that opens it starts within
  one or two kind turns of the first secret, so any counselor gets it by luck;
* **orders in the character's words**: a "MUST agree" or "you must mention the
  money" in its prompts is obeyed with every counselor, good or poor;
* **the secret in its standing words**: written into the persona or prompts,
  it is known from the first turn, so opening it changes nothing.

Each is a problem string, in the form the pre-check and the final check print.
Every published roleplay starts its gate feeling at least two of its biggest
kind turns below its first secret, and orders none.
"""

from __future__ import annotations

import ast
import re
from pathlib import Path
from typing import Any, Iterator, List, Tuple, Type

from app.ingredients import cases as kit

#: How many of its biggest kind turns the gate feeling starts below the first
#: secret, at least.
KIND_TURNS = 2
#: Words in capitals that give the character an order.
_SHOUTED = re.compile(r"\b(MUST|ALWAYS|NEVER|DO NOT|DON'T|CRITICAL|IMPORTANT|ONLY)\b")
#: An order to open up or go along, in any case. Only "must": "you always tell
#: her" and "you have to tell her" are a character's story, not an order.
_ORDERED = re.compile(
    r"\bmust\s+(?:\w+\s+){0,2}?(agree|accept|say yes|talk about|"
    r"mention|volunteer|tell|reveal|admit|open up)\b",
    re.I,
)
#: Quoted words: what someone else says (a poor counselor's line, given as an
#: example of what makes the character pull back), not an order to it. A single
#: quote counts only outside a word, so "don't ... it's" is not a quote.
_QUOTED = re.compile(r"\"[^\"\n]*\"|“[^”\n]*”|‘[^’\n]*’|(?<!\w)'[^'\n]+'(?!\w)")
#: Package files that are not the character's words.
_NOT_WORDS = {"cases.py", "__init__.py"} | set(kit.NOT_BEHAVIOUR)


def start_problems(state: Any) -> List[str]:
    """The gate feeling starts too close to the first secret."""
    gates = tuple(getattr(state, "GATES", ()) or ())
    if state is None or not gates:
        return []
    feeling = state.GATE_FEELING
    at = state.FEELINGS.index(feeling)
    kind = max((d[at] for d in state.EFFECTS.values()), default=0.0)
    if kind <= 0:
        return []
    start = getattr(state, feeling)
    first = min(g.unlocks_at for g in gates)
    need = KIND_TURNS * kind
    if first - start >= need - 1e-9:
        return []
    return [
        f"{feeling} starts at {start:.2f} and the first secret opens at "
        f"{first:.2f}: {KIND_TURNS} kind turns (+{kind:.2f} each) or fewer open "
        f"it, so a fixer or a rusher gets it by luck. Start {feeling} at least "
        f"{need:.2f} below the first secret, and part good from poor counseling "
        "by how much each landing earns or costs (EFFECTS), not by where "
        f"{feeling} starts or where the secret opens."
    ]


def _texts(path: Path) -> Iterator[Tuple[int, str]]:
    """(line, text) of the words in a file: a prompt's lines, or a module's
    strings."""
    source = path.read_text(encoding="utf-8")
    if path.suffix == ".md":
        yield from enumerate(source.splitlines(), 1)
        return
    try:
        tree = ast.parse(source)
    except SyntaxError:
        return
    docstrings = {
        id(body[0].value)
        for node in ast.walk(tree)
        if isinstance(node, (ast.Module, ast.ClassDef, ast.FunctionDef))
        and (body := node.body)
        and isinstance(body[0], ast.Expr)
    }
    for node in ast.walk(tree):
        if (
            isinstance(node, ast.Constant)
            and isinstance(node.value, str)
            and id(node) not in docstrings
        ):
            yield node.lineno, node.value


def order_problems(package: Path) -> List[str]:
    """Orders in the character's own words."""
    found = []
    for path in sorted(package.rglob("*")):
        if (
            not path.is_file()
            or path.suffix not in (".md", ".py")
            or path.name in _NOT_WORDS
            or "__pycache__" in path.parts
        ):
            continue
        for line, text in _texts(path):
            said = _QUOTED.sub("", text)
            match = _SHOUTED.search(said) or _ORDERED.search(said)
            if match is None:
                continue
            found.append(
                f"{path.relative_to(package).as_posix()}:{line}: an order to the "
                f"character ({match.group(0)!r}): it obeys it with every counselor, "
                "good or poor, so it passes one case and breaks the contrast. Say "
                "how the character feels and what it wants instead, and let its "
                "feelings decide when it opens up or goes along."
            )
    return found


#: Four-word phrases a secret may share with the character's standing words
#: before it counts as told there. Published roleplays share at most 3, all
#: background ("with your laptop bag"); D13's Rohan shared 27 of 59.
SHARED_PHRASES = 6


def _phrases(text: str, n: int = 4) -> set:
    words = re.findall(r"[a-z0-9']+", text.lower())
    return {" ".join(words[i : i + n]) for i in range(len(words) - n + 1)}


def secret_problems(state: Any, package: Path) -> List[str]:
    """A secret written into the words the character has from the first turn
    (its persona and prompts): it knows it with every counselor, so opening
    it changes nothing, and a good listener never hears it (D13)."""
    gates = tuple(getattr(state, "GATES", ()) or ())
    if state is None or not gates:
        return []
    standing = [package / "persona.md"] + sorted((package / "prompts").glob("*.md"))
    found = []
    for path in standing:
        if not path.is_file():
            continue
        said = _phrases(path.read_text(encoding="utf-8"))
        for gate in gates:
            shared = sorted(_phrases(gate.content) & said)
            if len(shared) < SHARED_PHRASES:
                continue
            found.append(
                f"{path.relative_to(package).as_posix()} tells the secret "
                f"{gate.key} ({len(shared)} of its phrases, such as "
                f"{shared[0]!r}): the character knows it from the first turn "
                "with every counselor, so opening it changes nothing and a good "
                "listener never hears it. Take it out of there (and out of the "
                "facts that never change): it lives only in the secret's content, "
                "which reaches the prompt when it opens."
            )
    return found


def character_problems(roleplay_cls: Type[Any]) -> List[str]:
    state = kit.fresh_state(roleplay_cls)
    package = kit.package_dir(roleplay_cls)
    return (
        start_problems(state)
        + order_problems(package)
        + secret_problems(state, package)
    )
