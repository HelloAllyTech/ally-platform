"""Integrity detector: is this learner relaying someone else's words?

The case this exists for: a learner running the roleplay while a second AI (a voice
assistant on a phone, a chat window they read from) decides what to say. The learner
then either repeats the AI's lines or the AI's voice reaches the mic. Nothing in the
audio path proves it, so this module scores *behavioural* signals that are cheap, free
of any model call, and visible live. It is a pure state machine — no LiveKit, no
network, no clock of its own — so every number below is unit-testable.

What it looks at
----------------
1. **Reply-latency regularity** (the main signal). A person composing their own reply
   takes longer for a longer, harder reply and shorter for an easy one, so the delay
   before they start speaking varies a lot. Someone waiting on a relay waits roughly
   the same time every turn — in the session that motivated this, 14 long replies
   started 2.6-4.7 s after the character stopped, whatever their length, where the
   same person's natural sessions started in under 1.2 s with a wide spread. Only
   *long* replies count: a one-word "yes" is quick for everyone.
2. **Polish** (supporting). Long replies with no restarts, repeats or fillers at all.
   Spoken language is messy; read-aloud text is not. Speech-to-text often tidies
   fillers away, so this is weak on its own and is weighted that way.
3. **Step-up** (supporting). Short, halting early turns followed by sustained long
   fluent ones. Legitimate learners warm up too, so it never decides anything alone.

4. **Giveaway phrases** (what was said). Two kinds, both seen in real sessions:

   * *Assistant speech* -- words only an AI session would say, reaching the mic: its
     "daily limit for voice" notice, "I'll stay in character", "paste her replies".
     One occurrence is ``flagged`` on its own. It also catches an AI that answers the
     character directly: it replies fast, so none of the timing signals fire.
   * *Relay cues* -- the learner talking to their helper, or the helper's coaching read
     out loud ("you could say something like ...", "gentle encouragement"). Each of
     these can be said innocently, so one kind never flags; two or more kinds, with at
     least one that points clearly at a helper, do.

   The patterns are mostly English: assistants and coaching in other languages are not
   caught.

How it decides
--------------
**Only what was said can flag a session.** Timing, polish and step-up top out at
``watch``: run over a whole course, ordinary learners fell inside the timing range and
many sessions with an AI voice fell outside it. Latency regularity still carries most
of the behavioural score, so a reviewer can rank ``watch`` sessions by it. The policy
is flag-for-review only -- nothing changes for the learner -- and the phrase lists and
thresholds are expected to move as reviewed flags come in. Thresholds live in
:class:`IntegrityThresholds` and are overridable from settings.

Measure latency with care. It is VAD speech onset minus the end of the *substantive*
agent turn: backchannels and fillers ("Hmm.") are not turns, and a learner who talks
over the agent (a barge-in) has no latency to measure.
"""

from __future__ import annotations

import re
import statistics
from dataclasses import asdict, dataclass, field
from typing import Any, Dict, List, Optional

LEVEL_CLEAR = "clear"
LEVEL_WATCH = "watch"
LEVEL_FLAGGED = "flagged"


#: Spoken-language messiness. Tokens are split on whitespace, not matched with ``\w``:
#: Python's ``\w`` does not count Devanagari (or other Indic) vowel signs as word
#: characters, so a regex "repeated word" check silently never fires on Hindi, which is
#: most of the traffic. The filler list is deliberately short — a long list would start
#: to match ordinary words and call clean speech messy.
_FILLER_RE = re.compile(r"(um+|uh+|erm?|hmm+|matlab|मतलब|हम्म|अम्म)", re.IGNORECASE)
_RESTART_RE = re.compile(r"\.{2,}|…|\s[-–—]\s")
_TOKEN_STRIP = ".,!?;:\"'()[]{}…-–—।"


def _tokens(text: str) -> List[str]:
    out = []
    for raw in (text or "").split():
        tok = raw.strip(_TOKEN_STRIP).lower()
        if tok:
            out.append(tok)
    return out


def _patterns(*exprs: str) -> List[re.Pattern]:
    return [re.compile(e, re.IGNORECASE) for e in exprs]


#: Words only an AI session would say. Keep these narrow: a match alone flags the
#: session, and "you have reached your limit" is something a counsellor can say to a
#: student.
_ASSISTANT_PATTERNS = _patterns(
    r"\blimit (?:for|of) (?:advanced )?voice\b",
    r"\bvoice (?:chat |mode )?(?:usage )?limit\b",
    r"\bas an ai (?:language model|assistant)\b",
    r"\bi(?:'m| am|\u2019m) (?:an ai (?:language model|assistant)|chatgpt)\b",
    r"\bupgrade to (?:chat ?gpt )?plus\b",
    r"\bcan(?:'t|not|\u2019t) be done by voice\b",
    r"\bpermission on your screen\b",
    # Running the exercise as a role play of its own.
    r"\bi(?:'ll| will|\u2019ll) (?:stay|respond) in character\b",
    r"\bstep(?:ping)? out of (?:the |this |my )?role ?play\b",
    r"\bjump back into the role ?play\b",
    r"\bset the role ?play aside\b",
    r"\bi was playing the teacher\b",
    # Working from something the learner pasted or shared.
    r"\bpaste (?:his|her|their|the) (?:replies|reply|response)\b",
    r"\bchecklist (?:on your screen|i shared)\b",
    r"\bthat checklist (?:shows|confirms)\b",
    r"\bthe screenshot (?:just )?shows\b",
    r"\bwhat would you like me to say back\b",
)

#: Talking to the helper, or reading its coaching aloud, grouped by kind. "Tell her
#: that ..." is left out: courses with a friend or parent in the story invite it.
_RELAY_CUES: Dict[str, List[re.Pattern]] = {
    "setup": _patterns(
        r"\blet me know and i(?:'ll| will|\u2019ll) (?:respond|reply|answer)\b",
        r"\bwhenever you (?:see|hear|get) (?:his|her|their|the) question\b",
        r"\bwhat should i (?:say|reply|respond|answer)\b",
    ),
    "coaching_script": _patterns(
        r"\byou (?:could|might|can) say,? something like\b",
        r"\byou could say,? [\"\u201c]",
        r"\bsomething like,? [\"\u201c]",
        r"\btiny script\b",
        r"\bhere(?:'s| is|\u2019s) how i(?:'m| am|\u2019m) structuring\b",
        r"\bhere is what you might consider\b",
        r"\bthe exact right question to ask\b",
        r"\byou(?:'re| are|\u2019re) handling this (?:really )?well\b",
    ),
    "coaching_note": _patterns(
        r"\backnowledge (?:the|his|her|their) (?:effort|feelings?|emotions?)\b",
        r"\bgentle encouragement\b",
        r"\bvalidate (?:his|her|their) (?:feelings?|emotions?)\b",
    ),
    "named_tool": _patterns(r"\bgemini\b", r"\bchat ?gpt\b"),
    "repeat": _patterns(r"\b(?:repeat|say) (?:it|that) again\b"),
}
#: Two kinds of cue only flag if one of them points clearly at a helper.
_STRONG_CUES = {"setup", "coaching_script", "coaching_note"}
#: One of these is worth a reviewer's look (``watch``) even on its own.
_WATCH_CUES = {"setup", "coaching_script", "named_tool"}


def _first_match(patterns: List[re.Pattern], text: str) -> Optional[str]:
    for pattern in patterns:
        found = pattern.search(text)
        if found:
            return found.group(0)
    return None


@dataclass(frozen=True)
class IntegrityThresholds:
    """Every tunable in one place. Defaults come from real sessions (see module doc)."""

    #: A reply counts toward latency/polish only at or above this many words.
    long_turn_words: int = 15
    #: Words an agent turn needs to count as a turn rather than a filler/backchannel.
    min_agent_turn_words: int = 6
    #: Latency samples ignored above this: a pause, a stall or a hold, not a delay.
    max_latency_s: float = 30.0
    #: Rolling window of most-recent long-reply latencies.
    window: int = 12
    #: Fewest samples before regularity is judged at all.
    min_latency_samples: int = 5
    #: Samples at which the evidence is considered full strength.
    full_latency_samples: int = 8
    #: A median below this is a person answering promptly, not waiting on a relay.
    min_median_latency_s: float = 1.8
    #: Coefficient of variation (stdev / median): at or below ``cv_full`` the
    #: regularity is full strength, at or above ``cv_zero`` it is none.
    cv_full: float = 0.25
    cv_zero: float = 0.45
    #: Polish: long replies this many words or more are the ones judged.
    polish_turn_words: int = 20
    polish_min_turns: int = 4
    #: Clean-reply share at which polish starts (0) and is full (1).
    polish_clean_zero: float = 0.7
    polish_clean_full: float = 1.0
    #: Step-up: needs this many learner turns; compares the first and last few.
    shift_min_turns: int = 7
    shift_early_turns: int = 3
    shift_late_turns: int = 4
    shift_late_min_words: int = 20
    shift_ratio_zero: float = 2.0
    shift_ratio_full: float = 4.0
    #: Score weights (sum to 100) and the level cut-off.
    weight_latency: float = 70.0
    weight_polish: float = 20.0
    weight_shift: float = 10.0
    watch_score: float = 35.0
    #: Giveaway phrases: points for a single kind of relay cue, and the score floors
    #: for two or more kinds and for assistant speech.
    points_single_cue: float = 10.0
    relay_cues_score: float = 75.0
    assistant_speech_score: float = 90.0


@dataclass
class Signal:
    """One contributing signal, with a plain-language reason an admin can read."""

    name: str
    strength: float  # 0..1
    points: float
    detail: str


@dataclass
class IntegrityAssessment:
    level: str
    score: float
    signals: List[Signal] = field(default_factory=list)
    learner_turns: int = 0
    long_replies: int = 0
    latency_samples: int = 0
    latency_median_s: Optional[float] = None
    latency_cv: Optional[float] = None

    def to_dict(self) -> Dict[str, Any]:
        out = asdict(self)
        out["score"] = round(self.score, 1)
        for s in out["signals"]:
            s["strength"] = round(s["strength"], 2)
            s["points"] = round(s["points"], 1)
        for key in ("latency_median_s", "latency_cv"):
            if out[key] is not None:
                out[key] = round(out[key], 2)
        return out


def _clamp01(x: float) -> float:
    return max(0.0, min(1.0, x))


def _words(text: str) -> int:
    return len((text or "").split())


def is_messy(text: str) -> bool:
    """True if the reply carries any marker of unplanned speech."""
    if _RESTART_RE.search(text or ""):
        return True
    toks = _tokens(text)
    if any(_FILLER_RE.fullmatch(t) for t in toks):
        return True
    # An immediate repeat ("so so", "भैया भैया"): a restart nobody scripts.
    return any(a == b for a, b in zip(toks, toks[1:]))


class IntegrityDetector:
    """Feed it speech events and committed turns; ask it for an assessment."""

    def __init__(self, thresholds: Optional[IntegrityThresholds] = None) -> None:
        self.t = thresholds or IntegrityThresholds()
        # Agent side.
        self._agent_speaking = False
        self._agent_end: Optional[float] = None
        self._last_agent_words = 0
        # Learner side: a latency measured at speech onset waits here until the
        # turn commits, so it can be paired with that turn's word count.
        self._pending_latency: Optional[float] = None
        self._learner_turn_words: List[int] = []
        self._long_clean: List[bool] = []  # one per learner turn >= polish_turn_words
        self._latencies: List[float] = []  # long replies only, in order
        # Giveaway phrases, kept for the whole session: the first match of each.
        self._assistant_phrase: Optional[str] = None
        self._relay_cues: Dict[str, str] = {}

    # -- agent events ------------------------------------------------------

    def on_agent_speaking(self, t: float) -> None:
        self._agent_speaking = True

    def on_agent_idle(self, t: float) -> None:
        """The agent stopped speaking: the start of the learner's clock."""
        if self._agent_speaking:
            self._agent_end = t
        self._agent_speaking = False

    def on_agent_item(self, text: str) -> None:
        """A committed agent utterance. Only its length is kept."""
        self._last_agent_words = _words(text)

    def reset_timing(self) -> None:
        """Forget the in-flight latency clock (paused call, test bot)."""
        self._agent_end = None
        self._pending_latency = None

    # -- learner events ----------------------------------------------------

    def on_learner_speech_start(self, t: float) -> None:
        """The learner began to speak; the first onset after an agent turn is timed."""
        if self._agent_speaking:
            # Talking over the agent: no reply delay exists to measure.
            self._agent_end = None
            return
        if self._agent_end is None:
            return  # already timed this agent turn (a pause inside one reply)
        if self._last_agent_words < self.t.min_agent_turn_words:
            self._agent_end = None  # that "turn" was a filler or backchannel
            return
        latency = t - self._agent_end
        self._agent_end = None  # one measurement per agent turn
        if 0.0 <= latency <= self.t.max_latency_s:
            self._pending_latency = latency

    def on_learner_item(self, text: str) -> None:
        """The learner's turn committed: pair it with any pending latency."""
        words = _words(text)
        if words == 0:
            self._pending_latency = None
            return
        self._scan_phrases(text)
        self._learner_turn_words.append(words)
        if words >= self.t.polish_turn_words:
            self._long_clean.append(not is_messy(text))
        if self._pending_latency is not None and words >= self.t.long_turn_words:
            self._latencies.append(self._pending_latency)
        self._pending_latency = None

    def _scan_phrases(self, text: str) -> None:
        if self._assistant_phrase is None:
            self._assistant_phrase = _first_match(_ASSISTANT_PATTERNS, text)
        for kind, patterns in _RELAY_CUES.items():
            if kind not in self._relay_cues:
                found = _first_match(patterns, text)
                if found:
                    self._relay_cues[kind] = found

    # -- assessment --------------------------------------------------------

    def assess(self) -> IntegrityAssessment:
        t = self.t
        signals: List[Signal] = []
        window = self._latencies[-t.window :]
        median = cv = None
        n = len(window)

        # 1. Reply-latency regularity.
        latency_pts = 0.0
        if n >= t.min_latency_samples:
            median = statistics.median(window)
            cv = statistics.pstdev(window) / median if median > 0 else None
            if cv is not None and median >= t.min_median_latency_s:
                regularity = _clamp01((t.cv_zero - cv) / (t.cv_zero - t.cv_full))
                evidence = min(1.0, n / t.full_latency_samples)
                strength = regularity * evidence
                latency_pts = strength * t.weight_latency
                if strength > 0:
                    signals.append(
                        Signal(
                            "reply_latency_regular",
                            strength,
                            latency_pts,
                            f"Over {n} long replies the learner started speaking a "
                            f"steady {median:.1f}s after the client finished "
                            f"(spread {cv * 100:.0f}% of that), whatever the reply's "
                            "length. People composing their own replies vary more.",
                        )
                    )

        # 2. Polish.
        polish_pts = 0.0
        recent_clean = self._long_clean[-t.window :]
        if len(recent_clean) >= t.polish_min_turns:
            clean = sum(recent_clean) / len(recent_clean)
            strength = _clamp01(
                (clean - t.polish_clean_zero)
                / (t.polish_clean_full - t.polish_clean_zero)
            )
            polish_pts = strength * t.weight_polish
            if strength > 0:
                signals.append(
                    Signal(
                        "reply_polish",
                        strength,
                        polish_pts,
                        f"{sum(recent_clean)} of {len(recent_clean)} recent long "
                        "replies had no repeats, restarts or fillers at all — "
                        "unusually tidy for speech.",
                    )
                )

        # 3. Step-up from short halting turns to long fluent ones.
        shift_pts = 0.0
        w = self._learner_turn_words
        if len(w) >= t.shift_min_turns:
            early = statistics.median(w[: t.shift_early_turns])
            late = statistics.median(w[-t.shift_late_turns :])
            if late >= t.shift_late_min_words:
                ratio = late / max(early, 1.0)
                strength = _clamp01(
                    (ratio - t.shift_ratio_zero)
                    / (t.shift_ratio_full - t.shift_ratio_zero)
                )
                shift_pts = strength * t.weight_shift
                if strength > 0:
                    signals.append(
                        Signal(
                            "fluency_step_up",
                            strength,
                            shift_pts,
                            f"Replies went from about {early:.0f} words early on to "
                            f"about {late:.0f} words now.",
                        )
                    )

        # 4. Giveaway phrases.
        cues = self._relay_cues
        several_cues = len(cues) >= 2
        cue_pts = t.points_single_cue if len(cues) == 1 else 0.0
        score = latency_pts + polish_pts + shift_pts + cue_pts
        cue_flag = several_cues and bool(_STRONG_CUES & cues.keys())

        if cues:
            if several_cues or _WATCH_CUES & cues.keys():
                floor = t.relay_cues_score if cue_flag else t.watch_score
                bump = max(0.0, floor - score)
                cue_pts += bump
                score += bump
            quoted = ", ".join(f'"{phrase}"' for phrase in cues.values())
            signals.append(
                Signal(
                    "relay_cue_phrases",
                    1.0 if several_cues else 0.5,
                    cue_pts,
                    f"The learner said {quoted}: this sounds like talking to a helper "
                    "or reading its coaching aloud.",
                )
            )

        if self._assistant_phrase is not None:
            points = max(0.0, t.assistant_speech_score - score)
            score += points
            signals.append(
                Signal(
                    "assistant_speech",
                    1.0,
                    points,
                    f'The learner\'s side said "{self._assistant_phrase}": these are '
                    "a voice assistant's own words.",
                )
            )

        if self._assistant_phrase is not None or cue_flag:
            level = LEVEL_FLAGGED
        elif score >= t.watch_score:
            level = LEVEL_WATCH
        else:
            level = LEVEL_CLEAR

        return IntegrityAssessment(
            level=level,
            score=score,
            signals=signals,
            learner_turns=len(w),
            long_replies=sum(1 for x in w if x >= t.long_turn_words),
            latency_samples=n,
            latency_median_s=median,
            latency_cv=cv,
        )
