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
let asks: string[] | null = null;

/**
 * The setup questions Ally's templates ask, longest first. A builder's answer is kept in the
 * owner's notes on one line behind its question ("What's the number … ? +91 …"); the question
 * is Ally's and only the answer is the builder's.
 */
function allyAsks(): string[] {
  if (asks) return asks;
  const out = new Set<string>();
  for (const template of TEMPLATES) {
    for (const t of [template, sessionVersionOf(template)]) {
      for (const q of t?.setup ?? []) {
        if (typeof q.ask === 'string' && q.ask.trim()) out.add(squash(q.ask));
      }
    }
  }
  asks = [...out].sort((a, b) => b.length - a.length);
  return asks;
}

/** A notes line without the template question it answers; other lines as they are. */
function withoutAsk(line: string, names: string[]): string {
  const text = squash(line);
  for (const ask of allyAsks()) {
    for (const form of [
      ask,
      ...names.map((n) => ask.split('{name}').join(n)),
    ]) {
      if (text.startsWith(`${form} `)) return text.slice(form.length).trim();
      if (text === form) return '';
    }
  }
  return line;
}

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
 * template's; notes that answer a template's setup questions give the answers without the
 * questions. Anything else is returned as it is.
 */
export function builderWritten(value: unknown, names: string[]): unknown {
  const ally = allyTexts();
  if (typeof value === 'string') {
    const text = asTemplate(value, names);
    if (!text) return null;
    if (ally.has(text)) return null;
    if (value.split('\n').some((line) => withoutAsk(line, names) !== line)) {
      const answers = value
        .split('\n')
        .map((line) => withoutAsk(line, names))
        .filter((line) => line.trim());
      return answers.length ? answers.join('\n') : null;
    }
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
