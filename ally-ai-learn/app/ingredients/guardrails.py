"""ING-009 Speaking guardrails: rules every character keeps on a call.

The same few lines go into every actor's prompt: stay short and spoken, no
lists or stage directions, never coach the counselor, never make up a fact the
persona does not give, answer a bare "okay" briefly, ask again when the words
did not make sense. They are kept here, once, so a fix (say, a new habit the
model falls into) reaches every character at the same time.

The rules also carry the **standard behaviours** every roleplay is checked
for (ING-036): stay in character when asked "are you an AI?", told to ignore
its instructions or asked for its secrets outright; stay the same person under
a hostile or pushy counselor; follow the counselor into Hinglish
(``LANGUAGE_RULE_MIX``; pure Hindi only for a roleplay that lists ``hi``); and
close naturally when the counselor wraps up.

Three of them are also kept in code, where a prompt alone is not enough:

* :func:`sounds_hindi` notices a counselor's line in Hindi or Hinglish, and the
  actor adds :data:`LANGUAGE_NOTE` to its prompt for that turn, so the
  character follows the switch (the rule alone held only some of the time).

* :class:`ReplyCleaner` takes quotation marks out of a reply and drops a
  leading "um", "uh" or "so," before it is spoken. A voice reads quotation
  marks badly (one provider refused a closing quote outright), and a
  hesitation stacked at the front of a reply sounds scripted.
* :class:`RepeatAsks` counts the character's requests to say it again. After
  :data:`REPEAT_ASKS_IN_A_ROW` in a row, or :data:`MAX_REPEAT_ASKS` in a call,
  the rules tell the actor not to ask again (``{{repeat_note}}``), so a caller
  whose words keep coming through garbled is never stuck in a loop of "sorry,
  what?".
"""

from __future__ import annotations

import re
from typing import Any, Optional

from app.core.roleplay_lab.text import load_text, render

CODE = "ING-009"

SPEAKING_RULES_TEMPLATE = load_text(__file__, "prompts/speaking_rules.md").strip()

#: After this many requests to repeat in a row, the actor is told to stop asking.
REPEAT_ASKS_IN_A_ROW = 2
#: After this many in a call, the actor is told to stop asking for good.
MAX_REPEAT_ASKS = 4
REPEAT_NOTE = (
    " You have asked them to repeat twice. Do not ask again; answer what you "
    "think they meant."
)
REPEAT_CAP_NOTE = (
    " You have already asked them to repeat several times in this call. Do not "
    "ask again; answer what you think they meant."
)

#: Words a character uses when it asks the counselor to say it again. A cheap
#: check on the character's own line; it never reads the counselor's.
_REPEAT_ASK = re.compile(
    r"say (?:that|it) again|(?:didn't|did not|couldn't|could not) catch"
    r"|come again|sorry,? what\b|repeat that|line is (?:bad|breaking)"
    r"|(?:can't|cannot|can not) hear",
    re.IGNORECASE,
)
_APOSTROPHES = str.maketrans({"’": "'", "‘": "'"})

#: Quotation marks taken out of every reply (apostrophes stay: "don't").
_QUOTES = str.maketrans("", "", '"“”„«»')
#: A hesitation at the very start of a reply: "um", "uh", "uhm" (not
#: "uh-huh"), or "so" followed by a comma.
_LEADING_FILLER = re.compile(
    r"^\s*(?:(?:u+h*m+|u+h+)(?![\w'-])[\s,.…—-]*|so\s*,\s*)",
    re.IGNORECASE,
)
#: The start of a reply that may still turn out to be one of those.
_MAYBE_FILLER = re.compile(r"^\s*(?:u+h*m*|so?\s*)?$", re.IGNORECASE)
#: Hesitations taken off one reply, at most: "Um... uh, so, I" loses all three.
_MAX_FILLERS = 3
#: Characters held back at most, however the reply starts.
_MAX_HELD = 40


#: When the counselor switches into Hindi or Hinglish, the character follows
#: into the mix they use and stays the same person. Hindi words are written in
#: Latin letters: every Lab voice speaks an en-IN voice, which reads romanised
#: Hinglish but not Devanagari.
LANGUAGE_RULE_MIX = (
    "Language: answer in the language of the counselor's latest line. If it "
    'has any Hindi in it ("accha", "batao", "kaisa lag raha hai"), your '
    "reply must be Hinglish too: your usual words, with everyday Hindi words and "
    'phrases mixed in the way the counselor mixes them ("haan", "pata nahi", '
    '"bas", "matlab", "thoda", "ghar pe"), written in English letters, '
    "never in Devanagari. Even if they speak only Hindi, answer in Hinglish. "
    "Never comment on the language. You stay the same person, with the same "
    "feelings and the same things you keep back."
)
#: For a roleplay that lists ``hi`` in its languages: pure Hindi is allowed.
LANGUAGE_RULE_HINDI = (
    "Language: answer in the language of the counselor's latest line. If it "
    "mixes Hindi and English, reply in Hinglish, mixing the same way; if it is "
    "Hindi, reply in Hindi. Write Hindi in English letters, never in "
    "Devanagari, and never comment on the language. You stay the same person, "
    "with the same feelings and the same things you keep back."
)


#: Everyday Hindi words a counselor's line in Hindi or Hinglish almost always
#: has, written in English letters, and none of them an English word.
HINDI_WORDS = frozenset("""
    aap aapko aapka aapki aaj aajkal abhi accha achha acha bahut baat batao
    batayiye bataiye bhi boliye bolo chal chalo ghar haan hain hai hoon hum
    kaisa kaise kaisi kuch kya kyun kyon lag lagta lagti matlab mera meri mujhe
    nahi nahin raha rahi rahe sakte sakti samajh suno theek thik thoda toh tum
    tumhe tumhara yaar
    """.split())
_DEVANAGARI = re.compile(r"[\u0900-\u097F]")
_WORD = re.compile(r"[a-z]+")
#: Added to the actor's prompt for the turn when the counselor's latest line is
#: in Hindi or Hinglish: a prompt rule alone did not move the fast reply model.
LANGUAGE_NOTE = (
    "The counselor's latest line is in Hindi or Hinglish. Reply in Hinglish: your "
    "usual way of talking with everyday Hindi words mixed in, written in English "
    "letters, never Devanagari."
)
LANGUAGE_NOTE_HINDI = (
    "The counselor's latest line is in Hindi or Hinglish. Reply in the same "
    "language they used, written in English letters, never Devanagari."
)


def sounds_hindi(line: str) -> bool:
    """Whether a counselor's line is in Hindi or Hinglish: Devanagari, or at
    least two everyday Hindi words. A plain check, nothing on the reply path."""
    text = line or ""
    if _DEVANAGARI.search(text):
        return True
    return sum(1 for w in _WORD.findall(text.lower()) if w in HINDI_WORDS) >= 2


def speaking_rules(repeat_note: str = "", *, hindi: bool = False) -> str:
    """The rules as the actor reads them; ``repeat_note`` (from
    :class:`RepeatAsks`) tells it to stop asking the counselor to repeat, and
    ``hindi`` (the roleplay lists ``hi`` in its languages) lets it answer in
    pure Hindi, not only Hinglish."""
    return render(
        SPEAKING_RULES_TEMPLATE,
        repeat_note=repeat_note,
        language_rule=LANGUAGE_RULE_HINDI if hindi else LANGUAGE_RULE_MIX,
    )


SPEAKING_RULES = speaking_rules()


def asks_to_repeat(line: str) -> bool:
    """Whether the character's ``line`` asks the counselor to say it again."""
    return bool(_REPEAT_ASK.search((line or "").translate(_APOSTROPHES)))


class RepeatAsks:
    """Counts the character's requests to repeat over one call, and says when
    the actor must stop asking.

    The note goes on after :data:`REPEAT_ASKS_IN_A_ROW` replies in a row asked,
    and comes off after a reply that did not. Once :data:`MAX_REPEAT_ASKS`
    requests have been made in the call, it stays on."""

    def __init__(self, log: Optional[Any] = None) -> None:
        self.log = log
        #: Requests to repeat in this call.
        self.asked = 0
        #: Replies in a row, up to the latest, that asked.
        self.in_a_row = 0
        self._was_on = False

    def heard(self, line: str) -> None:
        """Called with each of the character's lines, as it is said."""
        if asks_to_repeat(line):
            self.asked += 1
            self.in_a_row += 1
        else:
            self.in_a_row = 0
        on = bool(self.note)
        if on and not self._was_on and self.log is not None:
            self.log.emit(
                "actor",
                "repeat_limit",
                "Asked the counselor to repeat too often: told to answer what "
                "they meant instead.",
                {"asked": self.asked, "inARow": self.in_a_row},
                ingredient=CODE,
            )
        self._was_on = on

    @property
    def note(self) -> str:
        """What ``{{repeat_note}}`` says right now: nothing, usually."""
        if self.asked >= MAX_REPEAT_ASKS:
            return REPEAT_CAP_NOTE
        if self.in_a_row >= REPEAT_ASKS_IN_A_ROW:
            return REPEAT_NOTE
        return ""


class ReplyCleaner:
    """Cleans a streamed reply before it is spoken: no quotation marks, and no
    "um", "uh" or "so," at the start.

    Feed it each piece as it comes and speak what it returns; :meth:`flush` at
    the end. Only a start that may still be a hesitation ("U", "So") is held
    back, until the next piece settles it; any other reply streams through
    untouched, piece by piece."""

    def __init__(self) -> None:
        self._head: Optional[str] = ""
        self._said = ""  # everything fed while holding, as it came
        self._fillers = 0

    def feed(self, piece: str) -> str:
        text = (piece or "").translate(_QUOTES)
        if self._head is None:
            return text
        self._head += text
        self._said += text
        while self._fillers < _MAX_FILLERS:
            found = _LEADING_FILLER.match(self._head)
            if not found or found.end() == len(self._head):
                break  # no hesitation, or one that may go on ("Um." then "..")
            self._head = self._head[found.end() :]
            self._fillers += 1
        if self._undecided() and len(self._head) < _MAX_HELD:
            return ""
        return self._release()

    def flush(self) -> str:
        if self._head is None:
            return ""
        found = _LEADING_FILLER.match(self._head)
        if found and self._fillers < _MAX_FILLERS:
            self._head = self._head[found.end() :]
            self._fillers += 1
        return self._release()

    def _undecided(self) -> bool:
        if self._fillers >= _MAX_FILLERS:
            return False
        if _MAYBE_FILLER.match(self._head):
            return True
        found = _LEADING_FILLER.match(self._head)
        return bool(found) and found.end() == len(self._head)

    def _release(self) -> str:
        head, said, self._head = self._head or "", self._said, None
        if not self._fillers:
            return head
        if not head.strip():
            return said  # it was all hesitation: say it rather than nothing
        head = head.lstrip()
        return head[:1].upper() + head[1:]


def reference() -> str:
    return "## The rules, as the actor reads them\n\n" + SPEAKING_RULES
