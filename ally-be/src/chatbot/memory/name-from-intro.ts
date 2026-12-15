/**
 * A name the person stated outright (TF1 round 2, Saathi B-2): "my name is Asha", "mera naam
 * Asha hai", "मेरा नाम आशा है". Only those: never "call me…" ("Can someone call me back tomorrow
 * evening?") and never a bare "I'm…" ("I'm stressed", "I'm 16", "I'm scared"); those are left to
 * the model's own `remember` name op, which reads the whole conversation.
 */
const WORD = String.raw`[\p{L}\p{M}]{2,20}`;
const NAME = String.raw`(${WORD}(?:\s+${WORD})?)`;

const PATTERNS: RegExp[] = [
  new RegExp(
    String.raw`\bmy name is\s+${NAME}(?=\s*(?:[.,!?]|$|\s+and\b))`,
    'iu',
  ),
  new RegExp(String.raw`\bmera naam\s+${NAME}\s+(?:hai|h)\b`, 'iu'),
  new RegExp(String.raw`मेरा नाम\s+${NAME}\s+है`, 'u'),
];

/** Words that follow "my name is" without being a name ("my name is not important"). */
const NOT_A_NAME = new Set([
  'not',
  'none',
  'secret',
  'private',
  'unknown',
  'nothing',
  'anonymous',
  'important',
  'kya',
  'kuch',
  'nahi',
  'mat',
]);

/**
 * A message that is only a greeting and an introduction ("Hi, I'm Asha", "hello, I am Asha Rao"):
 * the same whole-message rule ally-ai uses to skip the search (`agent_runtime/greeting.py`). Never
 * "I'm X" inside a longer message, and never a state, a feeling or an age ("I'm stressed",
 * "I'm 16", "I'm scared").
 */
const GREETING_INTRO = new RegExp(
  String.raw`^\s*(?:(?:hi+|hey+|hello+|hiya|namaste|namaskar|good (?:morning|afternoon|evening))(?:\s+(?:ji|there|team))?[\s,.!-]*)?(?:i'?m|i am|im)\s+${NAME}[\s.!]*$`,
  'iu',
);
const NOT_A_NAME_AFTER_IM = new Set(
  `a an the so very really just not also still feeling fine good ok okay well sad scared stressed
  anxious worried tired afraid alone lonely lost confused upset depressed angry sorry sick ill
  unwell hurt pregnant new back here there home busy free done ready sure happy glad bored hungry
  broke stuck trapped dying nervous overwhelmed exhausted panicking crying struggling unsafe safe
  late early interested homeless suicidal desperate drunk high numb empty useless hopeless
  helpless worthless urgent serious alive dead better worse great awful terrible bad`.split(
    /\s+/,
  ),
);
const DESCRIBING = /(?:ing|ed|less|ful|ous|ive|ish)$/;

/**
 * FX1 N6 (TF2, Jeevan Dhara): an introduction that opens a longer message ("Hi, I'm Neha Sharma. I
 * want to donate blood.", "I am Vikram Singh and I'd like to volunteer"). The first turn was a clarify, so
 * the model's `remember` never ran and the WhatsApp profile name stayed. Only a name written with
 * capitals, ended by a full stop, "!" or "and", so "I'm stuck. Help" is never a name (and, as before,
 * "Hi, I'm Asha, are you open now?" isn't either).
 */
const INTRO_LEAD = new RegExp(
  String.raw`^\s*(?:(?:hi+|hey+|hello+|hiya|namaste|namaskar|good (?:morning|afternoon|evening))(?:\s+(?:ji|there|team))?[\s,.!-]*)?(?:i'?m|i am|im)\s+${NAME}(?=\s*[.!]|\s+and\b)`,
  'iu',
);
const CAPITALISED = /^\p{Lu}/u;

export function nameFromIntro(text: string | null | undefined): string | null {
  const said = (text ?? '').trim();
  if (!said || said.length > 300) return null;
  const intro = said.length <= 80 ? GREETING_INTRO.exec(said) : null;
  if (intro) {
    const words = intro[1].trim().split(/\s+/);
    const describes = words.some(
      (w) =>
        NOT_A_NAME_AFTER_IM.has(w.toLowerCase()) ||
        DESCRIBING.test(w.toLowerCase()),
    );
    if (!describes) {
      return words
        .map((w) => (/^[a-z]/.test(w) ? w[0].toUpperCase() + w.slice(1) : w))
        .join(' ');
    }
  }
  const lead = INTRO_LEAD.exec(said);
  if (lead) {
    const words = lead[1].trim().split(/\s+/);
    const named = words.every(
      (w) =>
        CAPITALISED.test(w) &&
        !NOT_A_NAME_AFTER_IM.has(w.toLowerCase()) &&
        !DESCRIBING.test(w.toLowerCase()),
    );
    if (named) return words.join(' ');
  }
  for (const pattern of PATTERNS) {
    const match = pattern.exec(said);
    if (!match) continue;
    const words = match[1].trim().split(/\s+/);
    if (words.some((w) => NOT_A_NAME.has(w.toLowerCase()))) return null;
    return words
      .map((w) => (/^[a-z]/.test(w) ? w[0].toUpperCase() + w.slice(1) : w))
      .join(' ');
  }
  return null;
}

/**
 * FIX-14DEC (P18, Brahmaputra): "oops its Ananya not anaya" was answered "Ananya it is", but
 * the next chat still said Anaya: a correction isn't "my name is…", so the run's guess could not
 * replace the name given earlier. A correction names both: the new name and the one it replaces
 * ("it's Ananya, not Anaya", "not Anaya, it's Ananya", "Anaya nahi, Ananya"). The caller replaces
 * the saved name only when `was` is that name, so "it's fine, not great" changes nothing.
 */
const LEAD = String.raw`^[^\p{L}]*(?:(?:oops|sorry|arre|arey|no|nope|actually|wait)[\s,.!]+)*`;
const CORRECTIONS: { re: RegExp; name: number; was: number }[] = [
  {
    re: new RegExp(
      String.raw`${LEAD}(?:(?:my )?name is|it'?s|its|it is|i'?m|i am|im)\s+${NAME}\s*,?\s+not\s+(${WORD})\b`,
      'iu',
    ),
    name: 1,
    was: 2,
  },
  {
    re: new RegExp(
      String.raw`${LEAD}not\s+(${WORD})\s*[,.!-]*\s*(?:(?:my )?name is|it'?s|its|it is|i'?m|i am|im)\s+${NAME}`,
      'iu',
    ),
    name: 2,
    was: 1,
  },
  {
    re: new RegExp(
      String.raw`${LEAD}(${WORD})\s+nahi+\s*[,.!-]*\s*(${WORD}(?:\s+(?!(?:hai|h)\b)${WORD})?)(?:\s+(?:hai|h))?[^\p{L}]*$`,
      'iu',
    ),
    name: 2,
    was: 1,
  },
];

/** Hinglish words around "nahi" that are never a name ("mujhe nahi pata"). */
const NOT_A_NAME_HI = new Set(
  `mujhe main mai hum tum aap yeh ye woh wo pata maloom malum chahiye hai hoon hu ho tha thi
  karna kar sakta sakti abhi kabhi bilkul accha acha theek thik haan`.split(
    /\s+/,
  ),
);

const titled = (words: string[]): string =>
  words
    .map((w) => (/^[a-z]/.test(w) ? w[0].toUpperCase() + w.slice(1) : w))
    .join(' ');

export function nameCorrection(
  text: string | null | undefined,
): { name: string; was: string } | null {
  const said = (text ?? '').trim();
  if (!said || said.length > 80) return null;
  for (const { re, name, was } of CORRECTIONS) {
    const match = re.exec(said);
    if (!match) continue;
    const words = match[name].trim().split(/\s+/);
    if (
      [...words, match[was].trim()].some(
        (w) =>
          NOT_A_NAME.has(w.toLowerCase()) ||
          NOT_A_NAME_AFTER_IM.has(w.toLowerCase()) ||
          NOT_A_NAME_HI.has(w.toLowerCase()),
      )
    )
      return null;
    const next = titled(words);
    const before = match[was].trim();
    if (next.toLowerCase() === before.toLowerCase()) return null;
    return { name: next, was: before };
  }
  return null;
}
