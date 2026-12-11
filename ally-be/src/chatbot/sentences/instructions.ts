import type { Lint, Sentence } from './sentence.types';
import { ruleText } from './words';

/**
 * TE1 (ENGINE-SPEC §10.1): an instruction that says the opposite of one of the owner's live rules.
 * Instructions shape wording only; the rule wins, and the owner is told at save
 * (TEXTS-TE1 `answers.instructions.rule_wins`). Pure.
 *
 * Phase 1 recognises the opposites of the rule kinds phase 1 runs, in English, Hindi and Hinglish.
 * The model check (`te1_instruction_conflict`, §10.3) for anything wider arrives with phase 2.
 */

interface Opposite {
  /** The rule this kind of instruction contradicts. */
  rule: (s: Sentence) => boolean;
  says: RegExp;
}

const NOT_NEGATED = (re: RegExp) =>
  new RegExp(
    `(?<!\\b(?:never|don'?t|do not|not|mat|nahi|nahin|न|नहीं|मत)\\s+)${re.source}`,
    'iu',
  );

const OPPOSITES: Opposite[] = [
  {
    rule: (s) =>
      s.def.when.id === 'when.every_reply' &&
      !!s.def.then?.some((t) => t.id === 'then.limit_questions'),
    says: /\b(?:all|every|several|multiple|many|both|two|three|four|five|\d+)\s+(?:of (?:the|your|my)\s+)?questions?\b[^.!?\n]*\b(?:together|at once|in one (?:message|reply|go))\b|\bask (?:them|everything) at once\b|(?:सारे|सभी|सब)\s+सवाल\s+एक\s+साथ|\b(?:saare|sabhi|sab)\s+(?:sawaal|sawal|questions)\s+ek\s+saath\b/iu,
  },
  {
    rule: (s) => !!s.def.then?.some((t) => t.id === 'then.stop_offers'),
    says: /\balways (?:offer|suggest|recommend|push|upsell)\b|हमेशा\s+\S*\s*(?:ऑफ़र|ऑफर|सुझा)|\bhamesha\s+(?:offer|suggest)\b/iu,
  },
  {
    rule: (s) => s.def.check?.id === 'check.never_diagnose',
    says: NOT_NEGATED(
      /\b(?:diagnose|tell (?:them|people) (?:what|which) (?:condition|disorder|illness)|name the (?:condition|disorder|illness))\b|निदान\s+(?:करें|बताएं)|\bdiagnos(?:e|is) (?:karo|karein|batao)\b/iu,
    ),
  },
  {
    rule: (s) => s.def.check?.id === 'check.guides_only',
    says: /\b(?:use your own|use general) knowledge\b|\banswer (?:anything|any question)\b|\bsearch the (?:web|internet)\b|अपनी जानकारी से (?:भी )?जवाब|\bapni (?:knowledge|jaankari) se (?:bhi )?jawab\b/iu,
  },
  {
    rule: (s) => s.def.check?.id === 'check.figures_from_sources',
    says: /\b(?:estimate|guess|make up|approximate)\b[^.!?\n]*\b(?:price|prices|cost|costs|fee|fees|amount|number|numbers|date|dates)\b|अंदाज़ा\s+(?:लगाकर|से)\s+\S*\s*(?:कीमत|फ़ीस|फीस)|\bandaza\b[^.!?\n]*\b(?:price|fees|kimat)\b/iu,
  },
];

export function instructionVsRules(
  text: string,
  rules: readonly Sentence[],
): Lint[] {
  const out: Lint[] = [];
  const body = (text ?? '').trim();
  if (!body) return out;
  for (const rule of rules.filter((r) => r.on && r.mode === 'live')) {
    if (OPPOSITES.some((o) => o.rule(rule) && o.says.test(body))) {
      out.push({
        code: 'instruction_vs_rule',
        level: 'note',
        message: `Your rule "${ruleText(rule.def)}" says otherwise. The rule wins; this instruction won't change it.`,
      });
    }
  }
  return out;
}
