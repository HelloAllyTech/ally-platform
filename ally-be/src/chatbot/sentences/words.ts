import { checkById, thenById, whenById } from './registry';
import type { Part, SentenceDef } from './sentence.types';

/**
 * TE1: a rule in owner words, filled from its blanks, never its code (TEXTS-TE1 §3: "Rules are
 * written as plain sentences from their blanks"). Pure.
 */

export interface Labels {
  list?: (key: string) => string;
  column?: (list: string, key: string) => string;
  staff?: (id: string) => string;
}

const fill = (sentence: string, part: Part, labels: Labels): string => {
  const s = part.settings ?? {};
  const list = typeof s.list === 'string' ? s.list : '';
  return sentence.replace(/\[([^\]]+)\]/g, (_, blank: string) => {
    switch (blank) {
      case 'n':
        return String(s.n ?? '…');
      case 'list':
        return list ? (labels.list?.(list) ?? list) : '…';
      case 'item':
        return String(s.item ?? 'entry');
      case 'column':
      case 'worked-out column':
        return typeof s.column === 'string'
          ? (labels.column?.(list, s.column) ?? s.column)
          : '…';
      case 'value':
        return s.value === undefined ? '…' : String(s.value);
      case 'detail':
        return String(s.detail ?? '…');
      case 'staff member':
        return typeof s.staff === 'string'
          ? (labels.staff?.(s.staff) ?? s.staff)
          : 'a staff member';
      default:
        return blank;
    }
  });
};

const question = (n: unknown) =>
  Number(n) === 1 ? 'one question' : `${String(n)} questions`;

/** "When a message comes outside your hours, then say when you open, and offer a call back." */
export function ruleText(def: SentenceDef, labels: Labels = {}): string {
  if (def.check) {
    const c = checkById(def.check.id);
    return c ? `${fill(c.sentence, def.check, labels)}.` : def.check.id;
  }
  const w = whenById(def.when.id);
  const whenText = w ? fill(w.sentence, def.when, labels) : def.when.id;
  const thens = (def.then ?? []).map((t) => {
    const e = thenById(t.id);
    return e ? fill(e.sentence, t, labels) : t.id;
  });
  const thenText =
    thens.length > 1
      ? `${thens.slice(0, -1).join(', ')} and ${thens[thens.length - 1]}`
      : (thens[0] ?? '…');
  if (def.when.id === 'when.every_reply') return `${whenText} ${thenText}.`;
  return `${whenText}, then ${thenText}.`;
}

/**
 * The same rule as "Here's what I'll do" says it: "It asks one question at a time." Falls back to
 * `ruleText` when there's no shorter way to say it.
 */
export function planText(def: SentenceDef, labels: Labels = {}): string {
  const first = def.then?.[0];
  if (
    def.when.id === 'when.every_reply' &&
    first?.id === 'then.limit_questions'
  ) {
    const n = first.settings?.n;
    return Number(n) === 1
      ? 'It asks one question at a time.'
      : `It asks at most ${question(n)} at a time.`;
  }
  if (def.check?.id === 'check.never_diagnose')
    return 'It never diagnoses or names a condition.';
  if (def.check?.id === 'check.guides_only')
    return 'It answers from your guides only.';
  if (def.check?.id === 'check.figures_from_sources')
    return "It only uses figures you've entered.";
  // COPY: needs approval (RX1 H6)
  if (def.check?.id === 'check.no_eligibility_verdict')
    return 'It never says whether someone qualifies.';
  return ruleText(def, labels);
}
