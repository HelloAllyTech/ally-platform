import type { RulesLevel } from './integrity-review.util';

/**
 * The integrity monitor's phrase rules over a finished session's learner turns.
 *
 * A copy of the phrase lists and level rule in ally-ai-learn
 * (`app/core/integrity/detector.py`), which runs them during the call. Change both together.
 * Copied, not called: the review must not wait on the voice service's release.
 */

const patterns = (...sources: string[]): RegExp[] =>
  sources.map((source) => new RegExp(source, 'i'));

/** Words only an AI session would say: one match flags the session. */
const ASSISTANT = patterns(
  '\\blimit (?:for|of) (?:advanced )?voice\\b',
  '\\bvoice (?:chat |mode )?(?:usage )?limit\\b',
  '\\bas an ai (?:language model|assistant)\\b',
  "\\bi(?:'m| am|\\u2019m) (?:an ai (?:language model|assistant)|chatgpt)\\b",
  '\\bupgrade to (?:chat ?gpt )?plus\\b',
  "\\bcan(?:'t|not|\\u2019t) be done by voice\\b",
  '\\bpermission on your screen\\b',
  "\\bi(?:'ll| will|\\u2019ll) (?:stay|respond) in character\\b",
  '\\bstep(?:ping)? out of (?:the |this |my )?role ?play\\b',
  '\\bjump back into the role ?play\\b',
  '\\bset the role ?play aside\\b',
  '\\bi was playing the teacher\\b',
  '\\bpaste (?:his|her|their|the) (?:replies|reply|response)\\b',
  '\\bchecklist (?:on your screen|i shared)\\b',
  '\\bthat checklist (?:shows|confirms)\\b',
  '\\bthe screenshot (?:just )?shows\\b',
  '\\bwhat would you like me to say back\\b',
);

/** Talking to a helper, or reading its coaching aloud, grouped by kind. */
const RELAY_CUES: Record<string, RegExp[]> = {
  setup: patterns(
    "\\blet me know and i(?:'ll| will|\\u2019ll) (?:respond|reply|answer)\\b",
    '\\bwhenever you (?:see|hear|get) (?:his|her|their|the) question\\b',
    '\\bwhat should i (?:say|reply|respond|answer)\\b',
  ),
  coaching_script: patterns(
    '\\byou (?:could|might|can) say,? something like\\b',
    '\\byou could say,? ["\\u201c]',
    '\\bsomething like,? ["\\u201c]',
    '\\btiny script\\b',
    "\\bhere(?:'s| is|\\u2019s) how i(?:'m| am|\\u2019m) structuring\\b",
    '\\bhere is what you might consider\\b',
    '\\bthe exact right question to ask\\b',
    "\\byou(?:'re| are|\\u2019re) handling this (?:really )?well\\b",
  ),
  coaching_note: patterns(
    '\\backnowledge (?:the|his|her|their) (?:effort|feelings?|emotions?)\\b',
    '\\bgentle encouragement\\b',
    '\\bvalidate (?:his|her|their) (?:feelings?|emotions?)\\b',
  ),
  named_tool: patterns('\\bgemini\\b', '\\bchat ?gpt\\b'),
  repeat: patterns('\\b(?:repeat|say) (?:it|that) again\\b'),
};
/** Two kinds of cue only flag if one of them points clearly at a helper. */
const STRONG_CUES = ['setup', 'coaching_script', 'coaching_note'];
/** One of these is worth a look even on its own. */
const WATCH_CUES = ['setup', 'coaching_script', 'named_tool'];

const firstMatch = (list: RegExp[], turns: string[]): string | null => {
  for (const turn of turns) {
    for (const pattern of list) {
      const found = turn.match(pattern);
      if (found) return found[0];
    }
  }
  return null;
};

export function assessIntegrityRules(learnerTurns: string[]): {
  level: RulesLevel;
  details: string[];
} {
  const details: string[] = [];
  const assistant = firstMatch(ASSISTANT, learnerTurns);
  if (assistant) {
    details.push(
      `The learner's side said "${assistant}": these are a voice assistant's own words.`,
    );
  }
  const cues = Object.entries(RELAY_CUES).flatMap(([kind, list]) => {
    const phrase = firstMatch(list, learnerTurns);
    return phrase ? [{ kind, phrase }] : [];
  });
  if (cues.length) {
    details.push(
      `The learner said ${cues.map((c) => `"${c.phrase}"`).join(', ')}: this sounds ` +
        'like talking to a helper or reading its coaching aloud.',
    );
  }
  const several = cues.length >= 2;
  if (
    assistant ||
    (several && cues.some((c) => STRONG_CUES.includes(c.kind)))
  ) {
    return { level: 'flagged', details };
  }
  const watch = several || cues.some((c) => WATCH_CUES.includes(c.kind));
  return { level: watch ? 'watch' : 'clear', details };
}
