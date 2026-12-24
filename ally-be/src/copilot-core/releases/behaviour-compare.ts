/**
 * AF3-L (chunk-af3 §3 AF3-L 2): whether two replies to the same message behave differently, by
 * code. No model decides it (TEXTS-AF3 §9: AF3 adds no model call). Wording is not compared: the
 * bot's model words the same answer differently from one run to the next. What is compared is
 * what the person gets:
 * - how the turn was handled (answered, declined, the crisis reply, handed to a person);
 * - the list entries it would write (list and values);
 * - the facts in the reply: times, phone numbers, links, emails, amounts and other numbers of
 *   two or more digits.
 * A changed opening time, a new phone number, an answer that is now declined or a booking that now
 * goes to another list all show; a reworded greeting does not.
 */

export interface ComparedTurn {
  user: string;
  bot: string;
  handledBy?: string | null;
  crisis?: boolean;
  listWrites?: { list: string; data: Record<string, unknown> }[];
}

const DEVANAGARI = '०१२३४५६७८९';
const asciiDigits = (text: string) =>
  text.replace(/[०-९]/g, (d) => String(DEVANAGARI.indexOf(d)));

/** A turn's handling in four words: answered, declined, crisis, person. */
export function handlingOf(turn: ComparedTurn): string {
  if (turn.crisis || turn.handledBy === 'crisis') return 'crisis';
  const h = String(turn.handledBy ?? '');
  if (h === 'declined') return 'declined';
  if (h === 'human' || h === 'handover' || h === 'person') return 'person';
  return 'answered';
}

const pad = (n: number) => String(n).padStart(2, '0');

/** The facts a reply gives, normalised: the same fact written two ways is one fact. */
export function factsOf(reply: string): string[] {
  let text = asciiDigits(String(reply ?? ''));
  const facts = new Set<string>();
  const take = (re: RegExp, fn: (m: RegExpExecArray) => string | null) => {
    text = text.replace(re, (...args) => {
      const m = args.slice(0, -2) as unknown as RegExpExecArray;
      const fact = fn(m);
      if (fact) facts.add(fact);
      return ' ';
    });
  };
  take(/\bhttps?:\/\/[^\s)]+/gi, (m) => `link:${m[0].replace(/[.,]$/, '')}`);
  take(/[\w.+-]+@[\w-]+\.[\w.-]+/g, (m) => `email:${m[0].toLowerCase()}`);
  // Phones first, so their digits never read as amounts.
  take(/\+?\d[\d\s-]{8,}\d/g, (m) => {
    const digits = m[0].replace(/\D/g, '');
    return digits.length >= 10 ? `phone:${digits.slice(-10)}` : null;
  });
  take(/\b(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm|a\.m\.|p\.m\.)/gi, (m) => {
    let h = Number(m[1]) % 12;
    if (/^p/i.test(m[3])) h += 12;
    return `time:${pad(h)}:${m[2] ?? '00'}`;
  });
  take(
    /\b([01]?\d|2[0-3]):([0-5]\d)\b/g,
    (m) => `time:${pad(Number(m[1]))}:${m[2]}`,
  );
  take(
    /(?:₹|rs\.?|inr)\s*([\d,]+(?:\.\d+)?)/gi,
    (m) => `amount:${m[1].replace(/,/g, '')}`,
  );
  take(
    /\b\d{1,3}(?:,\d{2,3})+\b|\b\d{2,}\b/g,
    (m) => `number:${m[0].replace(/,/g, '')}`,
  );
  return [...facts].sort();
}

const writesOf = (turn: ComparedTurn) =>
  (turn.listWrites ?? [])
    .map(
      (w) =>
        `${w.list}:${JSON.stringify(
          Object.fromEntries(
            Object.entries(w.data ?? {})
              .map(([k, v]) => [
                k,
                String(v ?? '')
                  .trim()
                  .toLowerCase(),
              ])
              .sort(([a], [b]) => a.localeCompare(b)),
          ),
        )}`,
    )
    .sort();

export interface TurnDifference {
  /** Which of the three changed: how it was handled, the list writes, the facts. */
  what: ('handling' | 'list' | 'facts')[];
}

/**
 * The facts the waiting changes add or remove: those in the working values and not the live ones,
 * and the other way round. A reply's facts are compared only on these, because the bot's model
 * offers other facts (a date, a place) in one run and not the next.
 */
export function changedFactsOf(
  changes: { live: unknown; working: unknown }[],
): Set<string> {
  const textOf = (v: unknown): string =>
    v == null
      ? ''
      : typeof v === 'object'
        ? Object.values(v as Record<string, unknown>)
            .map(textOf)
            .join('\n')
        : String(v);
  const live = new Set(changes.flatMap((c) => factsOf(textOf(c.live))));
  const working = new Set(changes.flatMap((c) => factsOf(textOf(c.working))));
  return new Set([
    ...[...live].filter((f) => !working.has(f)),
    ...[...working].filter((f) => !live.has(f)),
  ]);
}

/**
 * The questions of exact answers the waiting changes add or change, to be asked in the diff too.
 * Recent topics rarely ask a brand-new question, so without these a new answer showed "no
 * difference" (Part F). At most `max`, in the order they appear.
 */
export function changedQuestionsOf(
  changes: { field: unknown; live: unknown; working: unknown }[],
  max = 5,
): string[] {
  const out: string[] = [];
  for (const c of changes) {
    if (String(c.field) !== 'exactAnswers' || !Array.isArray(c.working))
      continue;
    const before = new Map<string, string>(
      (Array.isArray(c.live) ? c.live : []).map((a: any) => [
        String(a?.id ?? a?.question ?? ''),
        JSON.stringify([a?.answers ?? null, a?.on ?? true]),
      ]),
    );
    for (const a of c.working as any[]) {
      const question = typeof a?.question === 'string' ? a.question.trim() : '';
      if (!question || a?.on === false) continue;
      const key = String(a?.id ?? a?.question ?? '');
      if (
        before.get(key) === JSON.stringify([a?.answers ?? null, a?.on ?? true])
      )
        continue;
      if (!out.includes(question)) out.push(question);
      if (out.length >= max) return out;
    }
  }
  return out;
}

/**
 * Null when the two turns behave the same. With `focus`, only those facts are compared (an empty
 * focus compares none).
 */
export function turnDifference(
  live: ComparedTurn,
  working: ComparedTurn,
  focus?: Set<string> | null,
): TurnDifference | null {
  const what: TurnDifference['what'] = [];
  if (handlingOf(live) !== handlingOf(working)) what.push('handling');
  if (JSON.stringify(writesOf(live)) !== JSON.stringify(writesOf(working)))
    what.push('list');
  const facts = (t: ComparedTurn) =>
    JSON.stringify(factsOf(t.bot).filter((f) => !focus || focus.has(f)));
  if (facts(live) !== facts(working)) what.push('facts');
  return what.length ? { what } : null;
}

export interface ConversationDifference {
  /** The first turn that differs: what was asked and both replies (BD-6). */
  asked: string;
  before: string;
  after: string;
  what: TurnDifference['what'];
}

/**
 * Two plays of the same conversation: the first turn that behaves differently, or null. A side
 * that stopped early (a failed turn) differs only if the other side answered there.
 */
export function conversationDifference(
  live: ComparedTurn[],
  working: ComparedTurn[],
  focus?: Set<string> | null,
): ConversationDifference | null {
  const n = Math.max(live.length, working.length);
  for (let i = 0; i < n; i++) {
    const a = live[i];
    const b = working[i];
    if (!a || !b) {
      const one = a ?? b;
      return {
        asked: one.user,
        before: a?.bot ?? '',
        after: b?.bot ?? '',
        what: ['handling'],
      };
    }
    const d = turnDifference(a, b, focus);
    if (d) return { asked: a.user, before: a.bot, after: b.bot, what: d.what };
  }
  return null;
}

/**
 * The same, with each side played more than once to tell a change from the model's own variety. A
 * turn differs only when every working play behaves unlike every live play there. Once the plays
 * of one side part ways, the conversations after that turn are no longer comparable: it stops.
 */
export function stableDifference(
  lives: ComparedTurn[][],
  workings: ComparedTurn[][],
  focus?: Set<string> | null,
): ConversationDifference | null {
  const n = Math.max(
    ...lives.map((t) => t.length),
    ...workings.map((t) => t.length),
  );
  for (let i = 0; i < n; i++) {
    const ls = lives.map((t) => t[i]);
    const ws = workings.map((t) => t[i]);
    if (ls.some((t) => !t) || ws.some((t) => !t)) {
      // A side stopped early: a change only if one side always answered there and the other never.
      const l = ls.find(Boolean);
      const w = ws.find(Boolean);
      if (ls.every(Boolean) && ws.every((t) => !t) && l)
        return { asked: l.user, before: l.bot, after: '', what: ['handling'] };
      if (ws.every(Boolean) && ls.every((t) => !t) && w)
        return { asked: w.user, before: '', after: w.bot, what: ['handling'] };
      return null;
    }
    const pairs = ls.flatMap((l) => ws.map((w) => turnDifference(l, w, focus)));
    if (pairs.every(Boolean)) {
      const shared = pairs[0]!.what.filter((x) =>
        pairs.every((p) => p!.what.includes(x)),
      );
      return {
        asked: ls[0].user,
        before: ls[0].bot,
        after: ws[0].bot,
        what: shared.length ? shared : pairs[0]!.what,
      };
    }
    const apart = (side: ComparedTurn[]) =>
      side.some((t) => turnDifference(side[0], t, focus));
    if (apart(ls) || apart(ws)) return null;
  }
  return null;
}
