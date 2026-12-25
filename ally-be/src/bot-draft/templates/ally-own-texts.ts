import {
  TEMPLATES,
  installedInstructions,
} from 'src/chatbot/templates/templates';
import { sessionVersionOf } from 'src/chatbot/templates/session-templates';
import { LIBRARY_TEMPLATES } from './library-templates';

/**
 * The texts Ally's own templates write into a new bot (instructions, built-in rules, the decline
 * line), with the organisation's name as `{name}`. The first go-live's owner-text check reads
 * what the BUILDER wrote; these are Ally's words, reviewed with the template, and the check (a
 * model that is given the text alone) refused them at random: a guided session's own
 * instructions were turned down for "responding to someone's emotional state".
 *
 * Only an exact match is Ally's. A template text the builder changed, by one word, is the
 * builder's and is checked whole.
 */
const squash = (text: string): string => text.replace(/\s+/g, ' ').trim();

let corpus: Set<string> | null = null;

function allyTexts(): Set<string> {
  if (corpus) return corpus;
  const out = new Set<string>();
  const add = (text: unknown) => {
    if (typeof text === 'string' && text.trim()) out.add(squash(text));
  };
  for (const template of TEMPLATES) {
    for (const t of [template, sessionVersionOf(template)]) {
      if (!t) continue;
      add(t.instructions);
      add(installedInstructions(t, '{name}'));
    }
  }
  for (const template of LIBRARY_TEMPLATES) {
    add(template.persona.instructions);
    add(template.declineText);
    for (const rule of template.rules) add(rule);
  }
  corpus = out;
  return out;
}

/** The text with the bot's own names made `{name}` again, as the templates keep it. */
function asTemplate(text: string, names: string[]): string {
  let out = text;
  for (const name of [...names].sort((a, b) => b.length - a.length)) {
    if (name.trim().length >= 2) out = out.split(name.trim()).join('{name}');
  }
  return squash(out);
}

/**
 * What the builder wrote in a judged field: the value without Ally's own template texts, or null
 * when nothing of the builder's is left. A string that starts with a template's instructions and
 * goes on (the builder added to them) gives the addition; a list gives the items that are not a
 * template's. Anything else is returned as it is.
 */
export function builderWritten(value: unknown, names: string[]): unknown {
  const ally = allyTexts();
  if (typeof value === 'string') {
    const text = asTemplate(value, names);
    if (!text) return null;
    if (ally.has(text)) return null;
    // Installed instructions come first, the builder's own after a blank line.
    const [first, ...rest] = value.split(/\n\s*\n/);
    if (rest.length && ally.has(asTemplate(first, names))) {
      return rest.join('\n\n').trim() || null;
    }
    return value;
  }
  if (Array.isArray(value) && value.every((v) => typeof v === 'string')) {
    const own = (value as string[]).filter(
      (item) => !ally.has(asTemplate(item, names)),
    );
    return own.length ? own : null;
  }
  return value;
}
