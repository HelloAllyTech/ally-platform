"""MESH2: keys never reach a log line.

A builder's own OpenRouter key (and Ally's) look like ``sk-or-v1-…``. A provider's
error text, a traceback or a debug line could carry one, so every log line and the
debrief capture's error text pass through ``redact_keys``, which keeps only the
last 4 characters (how the screens show a key).
"""

from __future__ import annotations

import logging
import re

# OpenRouter's keys, and any other ``sk-…`` secret key, whole.
_KEY = re.compile(r"\bsk-(?:or-)?[A-Za-z0-9_\-]{12,}")


def redact_keys(text: str) -> str:
    """The text with every key masked as ``sk-…abcd``."""
    if not text or "sk-" not in text:
        return text
    return _KEY.sub(lambda m: f"sk-…{m.group(0)[-4:]}", text)


class RedactingFormatter(logging.Formatter):
    """A formatter whose whole output (message and traceback) has keys masked."""

    def format(self, record: logging.LogRecord) -> str:
        return redact_keys(super().format(record))
