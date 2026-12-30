"""Keep the client's own voice, picked up by the learner's microphone, out of the turn.

A learner on loudspeaker whose device does not cancel echo sends the client's
voice back to us. STT transcribes it as the learner, LiveKit treats it as a
barge-in, and the client is cut off and then answers itself: a one-sided
monologue that nobody can get a word into (prod session d78d4047, where almost
every "learner" line was the client's previous line). Echo cancellation belongs
on the device, and this does not replace it. It is the safety net for devices and
app versions that do not do it.

The guard compares what STT heard with what the client just said and removes the
part that is the client's own words. Counsellors mirror a client's words on
purpose, so two things must BOTH hold before anything is removed:

* timing: the speech overlapped the client's, or had no start of its own. A
  learner who waits for the client to finish and then repeats a phrase is never
  touched;
* wording: a verbatim run of several words, not a shared word or a paraphrase.

It runs inside ``stt_node``, ahead of LiveKit's interruption check and turn
detection, so an echo neither cuts the client off nor becomes a turn.
"""

from __future__ import annotations

import re
import time
import unicodedata
from collections import deque
from dataclasses import dataclass
from difflib import SequenceMatcher
from itertools import groupby
from typing import Callable, Optional

#: How long after overlapping speech ends its transcript may still arrive.
TRANSCRIPT_LAG_S = 2.5
#: Speech starting this soon after the client stops is still the client's tail,
#: delayed by the network and the learner's speaker.
PLAYBACK_TAIL_S = 0.7
#: Client utterances kept for comparison, fillers included (a cut-off reply is
#: often restarted, with a filler in between).
RECENT_UTTERANCES = 6
#: Verbatim words needed before a session has shown it echoes, and after.
FIRST_ECHO_MIN_WORDS = 4
CONFIRMED_ECHO_MIN_WORDS = 2
#: A run this long is an echo even inside a longer learner sentence.
LONG_RUN_WORDS = 7
#: Otherwise, this share of what was heard must be the client's words.
MIN_COVERAGE = 0.6
#: A run this short left over around an echo is misheard echo, not a turn.
MAX_STRAY_WORDS = 2
#: Unmatched words inside an echo (a misheard word) still counted as echo.
MAX_GAP_WORDS = 1

_AUDIO_TAG = re.compile(r"\[[^\]]*\]|<[^>]*>")
_SPLIT = re.compile(r"[\s\-\u2010-\u2015]+")


def _normalize(word: str) -> str:
    """Fold case, punctuation and the spellings STT and the LLM disagree on."""
    # NFD splits off the nukta (ज़ → ज + nukta), which transcripts often omit.
    word = unicodedata.normalize("NFD", word.casefold())
    word = word.replace("\u0901", "\u0902").replace("\u093c", "")
    # Letters, digits and combining marks (Indic vowel signs are marks).
    return "".join(c for c in word if unicodedata.category(c)[0] in "LNM")


def _tokens(text: str) -> list[tuple[str, str]]:
    """``(as written, normalized)`` for each word."""
    pairs = ((raw, _normalize(raw)) for raw in _SPLIT.split(text or "") if raw)
    return [(raw, norm) for raw, norm in pairs if norm]


def _similar(a: str, b: str) -> bool:
    """Whether two different words are one word spelled or heard differently."""
    if a[0] != b[0] or abs(len(a) - len(b)) > 2 or min(len(a), len(b)) < 3:
        return False
    return SequenceMatcher(None, a, b, autojunk=False).ratio() >= 0.75


@dataclass(frozen=True)
class EchoResult:
    """What is left of a transcript, and how many words were the client's."""

    text: str
    removed_words: int = 0

    @property
    def is_echo(self) -> bool:
        return self.removed_words > 0


class EchoGuard:
    """Tracks what the client said and when, and strips it from transcripts."""

    def __init__(self, clock: Callable[[], float] = time.monotonic):
        self._clock = clock
        self._utterances: deque[list[str]] = deque(maxlen=RECENT_UTTERANCES)
        self._agent_speaking = False
        self._agent_stopped_at: Optional[float] = None
        self._user_speaking = False
        self._user_overlapped = False
        self._user_started_at: Optional[float] = None
        self._overlap_ended_at: Optional[float] = None
        self._confirmed = False
        self.removed_count = 0

    # ---- what the client says -------------------------------------------

    def start_utterance(self) -> list[str]:
        """Open a client utterance; pass the return value to ``add_text``."""
        utterance: list[str] = []
        self._utterances.append(utterance)
        return utterance

    @staticmethod
    def add_text(utterance: list[str], text: str) -> None:
        """Append streamed text exactly as sent to TTS (chunks may split words)."""
        if text:
            utterance.append(text)

    def note_clip(self, text: str) -> None:
        """Record a short line played outside TTS (a filler or interim reply)."""
        self.add_text(self.start_utterance(), text)

    # ---- who is speaking --------------------------------------------------

    def on_agent_state(self, state: str) -> None:
        speaking = state == "speaking"
        if speaking and self._user_speaking:
            self._user_overlapped = True
        if self._agent_speaking and not speaking:
            self._agent_stopped_at = self._clock()
        self._agent_speaking = speaking

    def on_user_state(self, state: str) -> None:
        speaking = state == "speaking"
        now = self._clock()
        if speaking and not self._user_speaking:
            self._user_started_at = now
            self._user_overlapped = self._agent_speaking or (
                self._agent_stopped_at is not None
                and now - self._agent_stopped_at <= PLAYBACK_TAIL_S
            )
        elif self._user_speaking and not speaking and self._user_overlapped:
            self._overlap_ended_at = now
        self._user_speaking = speaking

    def _could_be_echo(self) -> bool:
        """Whether a transcript arriving now may be of the client's own voice."""
        if self._agent_speaking or (self._user_speaking and self._user_overlapped):
            return True
        now = self._clock()
        if (
            self._overlap_ended_at is not None
            and now - self._overlap_ended_at <= TRANSCRIPT_LAG_S
        ):
            return True
        # An echo too quiet for the VAD: a transcript with no learner speech
        # detected since the client stopped.
        stopped = self._agent_stopped_at
        return (
            stopped is not None
            and now - stopped <= TRANSCRIPT_LAG_S
            and (self._user_started_at is None or self._user_started_at < stopped)
        )

    # ---- the comparison ---------------------------------------------------

    def filter(self, text: str, *, is_final: bool) -> EchoResult:
        """Return ``text`` without the client's own words.

        An interim may be too short to judge, and passing it on would already cut
        the client off. So an interim made only of the client's words is held
        back; the final, or a longer interim, decides.
        """
        unchanged = EchoResult(text)
        heard = _tokens(text)
        if not heard or not self._could_be_echo():
            return unchanged

        floor = CONFIRMED_ECHO_MIN_WORDS if self._confirmed else FIRST_ECHO_MIN_WORDS
        words = [norm for _, norm in heard]
        mask = [False] * len(words)
        longest = 0
        for utterance in self._utterances:
            spoken = [n for _, n in _tokens(_AUDIO_TAG.sub(" ", "".join(utterance)))]
            longest = max(longest, self._mark_matches(words, spoken, mask))
        self._fill_gaps(mask)
        covered = sum(mask)
        if not covered:
            return unchanged

        if not is_final and covered == len(heard):
            return EchoResult("", covered)
        if longest < floor or (
            longest < LONG_RUN_WORDS and covered / len(heard) < MIN_COVERAGE
        ):
            return unchanged

        self._drop_strays(mask)
        kept = [raw for (raw, _), echoed in zip(heard, mask) if not echoed]
        if is_final:
            self.removed_count += 1
            if longest >= FIRST_ECHO_MIN_WORDS:
                self._confirmed = True
        return EchoResult(" ".join(kept), len(heard) - len(kept))

    @staticmethod
    def _mark_matches(heard: list[str], spoken: list[str], mask: list[bool]) -> int:
        """Mark in ``mask`` the heard words found in ``spoken``; longest run."""
        vocabulary = dict.fromkeys(spoken)
        heard = [
            (
                word
                if word in vocabulary
                else next((s for s in vocabulary if _similar(word, s)), word)
            )
            for word in heard
        ]
        longest = 0
        matcher = SequenceMatcher(None, heard, spoken, autojunk=False)
        for start, _, size in matcher.get_matching_blocks():
            # A lone shared word is a coincidence unless it is all that was heard.
            if size == 0 or (size < 2 and size != len(heard)):
                continue
            longest = max(longest, size)
            mask[start : start + size] = [True] * size
        return longest

    @staticmethod
    def _drop_strays(mask: list[bool]) -> None:
        """Mark the scraps between and around echoed runs as echo too."""
        start = 0
        for echoed, group in groupby(list(mask)):
            size = len(list(group))
            if not echoed and size <= MAX_STRAY_WORDS:
                mask[start : start + size] = [True] * size
            start += size

    @staticmethod
    def _fill_gaps(mask: list[bool]) -> None:
        """Count a misheard word between two echoed runs as echo."""
        previous_end: Optional[int] = None
        for index, echoed in enumerate(mask):
            if not echoed:
                continue
            if previous_end is not None and index - previous_end <= MAX_GAP_WORDS:
                mask[previous_end:index] = [True] * (index - previous_end)
            previous_end = index + 1
