"""Stage directions: never spoken on a Lab call, and caught before a roleplay ships.

A character model sometimes writes what it does instead of only what it says:
``*breathes in*``, ``(sighs)``, ``[pause]``. Text-to-speech reads those aloud
("asterisk breathes in asterisk", or just "breathes in" once LiveKit's markdown
filter drops the asterisks), and the realism judge rightly calls them scripted.
The speaking rules (ING-009) tell the character not to; this module is the
guard in code, and the check that tells a builder it happened.

What counts as a stage direction, decided by plain regular expressions, no
model:

* ``*…*`` (one or more asterisks each side, up to 80 characters between, one
  line): always. A spoken reply has no use for asterisks, and an emphasised
  word (``*really*``) is no loss when the sentence around it stays.
* ``[…]`` (up to 80 characters, one line): always, except on a call whose
  voice reads ElevenLabs audio tags (``keep_audio_tags``, see
  ``app/core/roleplay_lab/audio_tags.py``): there a ``[sighs]`` is a sound
  the voice makes, not a word it reads, so brackets are kept and capped
  per reply instead.
* ``(…)`` only when what is inside reads as an action: up to 60 characters
  and 6 words, starting with a lowercase letter, made only of lowercase
  letters, spaces, hyphens, apostrophes and commas, so no capital, digit or
  sentence punctuation: ``(sighs)``, ``(laughs nervously)``, ``(long pause)``.
  ``(I think)``, ``(about 3 weeks)`` or ``(see? I told you.)`` are kept as
  speech. A short lowercase aside like ``(you know)`` would be dropped too;
  the check then names it, so a builder sees it.

Where it runs:

* :func:`guard_speech` wraps a Lab character's ``llm_node`` when a voice call
  starts (``LabSession.start_voice``), so the words go to speech, the
  transcript and the next turn's history without them. It streams: text
  passes straight through, and only text after an opening ``*``, ``[`` or a
  ``(`` that may still be an action is held, until it closes or proves not to
  be one (80 characters at most). No model call, so nothing is added to the
  wait for a reply. The text Lab of test cases does not use it, so a case
  still sees what the model wrote.
* :func:`results_problems` reads a roleplay's ``TESTS.json`` for character
  lines with a stage direction; ``builder verify`` fails on any.
* :func:`stage_direction_failures` is the same check for one case run's lines.

Not every Lab roleplay pins the same ingredient versions, and the files that
are an ingredient's source are fingerprinted into every roleplay's test
results (``app/ingredients/cases.py``), so this lives in its own module.
"""

from __future__ import annotations

import inspect
import re
from typing import Any, AsyncIterator, Callable, Dict, List, Optional, Sequence, Tuple

from app.core.logger import get_logger

logger = get_logger(__name__)

#: The ingredient whose promise this keeps (speaking guardrails: no stage
#: directions), for the activity log's per-ingredient counts.
CODE = "ING-009"

#: The most text held back after an opening mark while it may still be a
#: stage direction. Past it, the mark was not one and the text is spoken.
MAX_HELD = 80
#: An action in parentheses: at most this many characters and words.
MAX_PAREN_CHARS = 60
MAX_PAREN_WORDS = 6

_COMPLETE = {
    "*": re.compile(r"\*+([^*\n]{1,%d}?)\*+" % MAX_HELD),
    "[": re.compile(r"\[([^\[\]\n]{1,%d})\]" % MAX_HELD),
    "(": re.compile(r"\(([^()\n]{1,%d})\)" % MAX_PAREN_CHARS),
}
#: What may still become a stage direction once more text arrives.
_PARTIAL = {
    "*": re.compile(r"\*+[^*\n]{0,%d}" % MAX_HELD),
    "[": re.compile(r"\[[^\[\]\n]{0,%d}" % MAX_HELD),
    "(": re.compile(r"\((?:[a-z][a-z' ,-]{0,%d})?" % (MAX_PAREN_CHARS - 1)),
}
_ACTION = re.compile(r"[a-z][a-z' ,-]*")
_OPENERS = re.compile(r"[*\[(]")
#: The same, when ``[audio tags]`` are kept.
_OPENERS_KEEPING_TAGS = re.compile(r"[*(]")
#: Punctuation that sticks to the word before it.
_TRAILING_MARKS = ",.;:!?…"
#: Punctuation that cannot start a reply.
_LEADING_MARKS = ",;:"


def _is_direction(opener: str, inside: str) -> bool:
    inside = inside.strip()
    if not inside:
        return False
    if opener != "(":
        return True
    return bool(_ACTION.fullmatch(inside)) and len(inside.split()) <= MAX_PAREN_WORDS


class StageDirectionFilter:
    """Removes stage directions from a streamed reply.

    :meth:`feed` each piece and speak what it returns; :meth:`flush` at the
    end. What it removed is in :attr:`removed`. Where a direction was taken
    out, the text around it is tidied: no doubled space, no space before a
    comma or full stop, and no comma at the start of the reply.

    ``keep_brackets`` leaves ``[…]`` alone (they are ElevenLabs audio tags,
    capped elsewhere); ``*…*`` and ``(…)`` actions are still taken out."""

    def __init__(self, keep_brackets: bool = False) -> None:
        self._openers = _OPENERS_KEEPING_TAGS if keep_brackets else _OPENERS
        self.removed: List[str] = []
        self._buf = ""
        self._space = ""  # whitespace waiting for the next word
        self._said = False
        self._just_dropped = False

    def feed(self, piece: str) -> str:
        self._buf += piece or ""
        return self._drain(final=False)

    def flush(self) -> str:
        out = self._drain(final=True)
        space, self._space = self._space, ""
        return out if self.removed else out + space

    def _drain(self, *, final: bool) -> str:
        out: List[str] = []
        while self._buf:
            found = self._openers.search(self._buf)
            if found is None:
                self._emit(self._buf, out)
                self._buf = ""
                break
            if found.start():
                self._emit(self._buf[: found.start()], out)
                self._buf = self._buf[found.start() :]
            opener = self._buf[0]
            complete = _COMPLETE[opener].match(self._buf)
            if complete is not None:
                segment = complete.group(0)
                if _is_direction(opener, complete.group(1)):
                    self.removed.append(segment)
                    self._just_dropped = True
                else:
                    self._emit(segment, out)
                self._buf = self._buf[complete.end() :]
                continue
            if not final and _PARTIAL[opener].fullmatch(self._buf):
                break  # may still close as a stage direction: wait for more
            self._emit(opener, out)
            self._buf = self._buf[1:]
        return "".join(out)

    def _emit(self, text: str, out: List[str]) -> None:
        for ch in text:
            if ch.isspace():
                self._space += ch
                continue
            if self._just_dropped:
                if not self._said and ch in _LEADING_MARKS:
                    continue
                if ch in _TRAILING_MARKS or not self._said:
                    self._space = ""
                elif self._space:
                    self._space = " "
            out.append(self._space + ch)
            self._space = ""
            self._said = True
            self._just_dropped = False


def strip_stage_directions(text: str) -> str:
    """``text`` without its stage directions."""
    cleaner = StageDirectionFilter()
    return cleaner.feed(text) + cleaner.flush()


def find_stage_directions(text: str) -> List[str]:
    """The stage directions in ``text``, as written, in order."""
    cleaner = StageDirectionFilter()
    cleaner.feed(text or "")
    cleaner.flush()
    return cleaner.removed


# -- the live guard -------------------------------------------------------------------


async def _aclose(stream: Any) -> None:
    closer = getattr(stream, "aclose", None)
    if closer is None:
        return
    try:
        await closer()
    except Exception:  # noqa: BLE001 - it was already finished, or broken
        logger.debug("[ROLEPLAY_LAB] closing a reply stream failed", exc_info=True)


async def without_stage_directions(
    stream: Any,
    on_removed: Optional[Callable[[List[str]], None]] = None,
    audio_tag_cap: Optional[int] = None,
) -> AsyncIterator[Any]:
    """``stream`` (an async iterable of text pieces) without stage
    directions. Anything that is not text passes through untouched.
    ``on_removed`` hears what was taken out, once, after the last piece.
    ``audio_tag_cap`` (not None) keeps ``[audio tags]`` and drops those past
    that many in the reply."""
    cleaner = StageDirectionFilter(keep_brackets=audio_tag_cap is not None)
    limiter = _tag_limiter(audio_tag_cap)
    try:
        async for piece in stream:
            if isinstance(piece, str):
                text = limiter.feed(cleaner.feed(piece))
                if text:
                    yield text
            else:
                yield piece
        rest = limiter.feed(cleaner.flush()) + limiter.flush()
        if rest:
            yield rest
    finally:
        await _aclose(stream)
        if cleaner.removed and on_removed is not None:
            try:
                on_removed(list(cleaner.removed))
            except Exception:  # noqa: BLE001 - a note must never break a reply
                logger.debug("[ROLEPLAY_LAB] noting a stage direction failed")


def _tag_limiter(cap: Optional[int]) -> Any:
    """The per-reply cap on ``[audio tags]`` (the same one the live
    simulations use); a pass-through when tags are not kept."""
    from app.core.livekit.reply_shaping import AudioTagLimiter

    return AudioTagLimiter(cap)


def guard_speech(
    agent: Any, log: Any = None, audio_tag_cap: Optional[int] = None
) -> None:
    """Make ``agent``'s replies (its ``llm_node``) free of stage directions,
    for a voice call. ``log`` (an activity log) records each reply that had
    one, as ``actor.stage_direction`` under ING-009. ``audio_tag_cap`` (set
    when the voice reads ElevenLabs audio tags) keeps ``[tags]``, at most
    that many a reply. Safe to call twice; an agent with no ``llm_node`` is
    left alone."""
    original = getattr(agent, "llm_node", None)
    if original is None or getattr(original, "strips_stage_directions", False):
        return

    def note(removed: List[str]) -> None:
        logger.info("[ROLEPLAY_LAB] removed stage directions: %s", removed)
        if log is not None:
            log.emit(
                "actor",
                "stage_direction",
                "Took a stage direction out of the reply before it was spoken: "
                + ", ".join(removed),
                {"removed": removed},
                ingredient=CODE,
            )

    async def _settled(result: Any) -> Any:
        value = await result
        if isinstance(value, str):
            return _cleaned(value)
        if value is None:
            return None
        return without_stage_directions(value, note, audio_tag_cap)

    def _cleaned(text: str) -> str:
        if audio_tag_cap is None:
            removed = find_stage_directions(text)
            if removed:
                note(removed)
            return strip_stage_directions(text)
        cleaner = StageDirectionFilter(keep_brackets=audio_tag_cap is not None)
        limiter = _tag_limiter(audio_tag_cap)
        spoken = limiter.feed(cleaner.feed(text)) + limiter.feed(cleaner.flush())
        if cleaner.removed:
            note(cleaner.removed)
        return spoken + limiter.flush()

    def llm_node(chat_ctx: Any, tools: Any, model_settings: Any) -> Any:
        result = original(chat_ctx, tools, model_settings)
        if isinstance(result, str):
            return _cleaned(result)
        if inspect.isawaitable(result):
            return _settled(result)
        if result is None:
            return None
        return without_stage_directions(result, note, audio_tag_cap)

    llm_node.strips_stage_directions = True  # type: ignore[attr-defined]
    agent.llm_node = llm_node


# -- the check ------------------------------------------------------------------------

#: Speakers whose lines are the character's, in a case's lines or a sample.
_CHARACTER = {"character", "assistant"}


def _problem(where: str, found: Sequence[str], line: str) -> str:
    shown = line if len(line) <= 160 else line[:157] + "..."
    return (
        f"{where}: the character wrote a stage direction "
        f"({', '.join(found)}), which a voice call would read aloud. "
        f'Line: "{shown}". Show a breath or a pause in words instead '
        '("okay... in... out...").'
    )


def stage_direction_failures(
    lines: Sequence[Tuple[str, str]], where: str = "the reply"
) -> List[str]:
    """One failure per character line, in ``(speaker, text)`` lines, that
    has a stage direction."""
    found_all = []
    for speaker, text in lines:
        if speaker not in _CHARACTER:
            continue
        found = find_stage_directions(text)
        if found:
            found_all.append(_problem(where, found, text))
    return found_all


def results_problems(results: Optional[Dict[str, Any]]) -> List[str]:
    """Character lines with a stage direction in a roleplay's ``TESTS.json``
    (each case's sample call)."""
    problems: List[str] = []
    for case in (results or {}).get("cases") or []:
        sample = case.get("sample") or {}
        lines = [
            (str(line.get("speaker", "")), str(line.get("text", "")))
            for line in sample.get("lines") or []
            if isinstance(line, dict)
        ]
        problems += stage_direction_failures(lines, str(case.get("id", "a case")))
    return problems
