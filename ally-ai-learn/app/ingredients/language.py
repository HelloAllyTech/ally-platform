"""ING-012 Language packs (draft, needs native-speaker review).

How people actually talk on a call in a given language and place: the mix of
languages, everyday words, what sounds natural and what sounds like a
textbook. A roleplay that speaks a language takes its pack into the persona or
the actor prompt, so every Hindi-mixed character does not have to rediscover
"yaar" and "matlab", and a native speaker reviews the pack once, not every
roleplay.

Draft: seeded from how Priya talks; not yet used by a roleplay, and no pack is
marked reviewed. :meth:`LanguagePack.prompt_block` refuses an unreviewed pack.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Tuple


@dataclass(frozen=True)
class LanguagePack:
    code: str
    name: str
    #: The base language the voice kit (ING-019) speaks it in.
    voice_language: str
    how_people_talk: str
    #: (word, what it means or does in a sentence)
    everyday_words: Tuple[Tuple[str, str], ...]
    avoid: str
    reviewed: bool = False

    def prompt_block(self) -> str:
        """The pack as a paragraph for a persona or actor prompt."""
        if not self.reviewed:
            raise ValueError(f"{self.code} needs a native speaker's review first")
        words = ", ".join(f'"{w}" ({meaning})' for w, meaning in self.everyday_words)
        return (
            f"{self.how_people_talk} Words you use naturally: {words}. "
            f"Avoid: {self.avoid}"
        )


HINGLISH = LanguagePack(
    code="en-IN-hinglish",
    name="Indian English, mixed with Hindi",
    voice_language="en",
    how_people_talk=(
        "Indian English with Hindi words dropped in, more of them when upset or "
        "tired. Short sentences when anxious; apologises often; brushes things off."
    ),
    everyday_words=(
        ("yaar", "friend; softens a sentence"),
        ("matlab", "I mean"),
        ("pata nahi", "I don't know"),
        ("bas", "that's all; enough"),
        ("accha", "okay; I see"),
    ),
    avoid=(
        "whole sentences in formal Hindi, and slang from outside India, such as "
        "'mate' or 'y'all'."
    ),
)

PACKS: Tuple[LanguagePack, ...] = (HINGLISH,)


def reference() -> str:
    lines = []
    for pack in PACKS:
        lines += [
            f"## {pack.name} (`{pack.code}`)",
            "",
            pack.how_people_talk,
            "",
            "| Word | Meaning |",
            "|---|---|",
        ]
        lines += [f"| {w} | {m} |" for w, m in pack.everyday_words]
        lines += [
            "",
            f"Avoid: {pack.avoid}",
            "",
            f"Reviewed by a native speaker: {'yes' if pack.reviewed else 'not yet'}.",
        ]
    return "\n".join(lines)
