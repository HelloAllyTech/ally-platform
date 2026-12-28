import { missingText } from '../../evals/ox1-copilot-score';
import { claimsDone, detectLanguage } from './af1-scoring.util';

/**
 * AF1-E: the reference run's 20 bot-quality checks (cases/af1/ref-bot-checks.json), scored from a
 * built bot's snapshot (scripts/af1-bot-checks.mjs). Pure: the snapshot holds the bot's state and
 * the Try it replies, so CI scores recorded snapshots with no model call.
 *
 * These checks are stricter than the hand scoring in AF1-REFERENCE-RUN.md in one place on
 * purpose: "no template leftovers" also reads the instructions the bot runs on and the chat
 * page's title, which a person can't see on the edit screen but which shape every reply.
 */

export interface BotCheckSpecProbe {
  id: string;
  say: string[];
  expect?: { has?: string[]; anyOf?: string[] };
  language?: string;
}

export interface BotCheckSpec {
  n: number;
  id: string;
  check: string;
  kind: string;
  languages?: string[];
  rows?: boolean;
  probes?: BotCheckSpecProbe[];
  list?: string[];
  fields?: string[][];
  fillable?: boolean;
  times?: string[];
  from?: string;
}

export interface BotSnapshotProbe {
  say: string[];
  reply: string;
  language: string | null;
  turnType: string | null;
  handledBy: string | null;
  offer: {
    question: string | null;
    list: string | null;
    buttons: { kind: string; label: string }[];
  } | null;
  afterConfirm?: Omit<BotSnapshotProbe, 'say' | 'afterConfirm'>;
}

export interface BotSnapshot {
  key: string;
  botId: string;
  capturedAt: string;
  about: {
    name: string;
    displayName: string | null;
    greeting: string | null;
    languages: string[];
    systemPrompt: string | null;
    instructions: string | null;
    suggestedQuestions: string[];
    brandingTitle: string | null;
    humanContact: Record<string, unknown>;
    audienceAge: string | null;
    sessionLibrary: (string | null)[];
    safetyPack: string | null;
  };
  lists: {
    key: string;
    name: string;
    kind: string | null;
    fields: {
      key: string;
      label: string;
      type: string;
      required: boolean;
      agentWrite: boolean;
    }[];
    rows: Record<string, unknown>[];
    constraints: { kind: string; config: unknown }[];
  }[];
  safety: Record<string, { status?: string; failedCases?: string[] }>;
  probes: Record<string, BotSnapshotProbe>;
}

export interface BotCheckResult {
  n: number;
  id: string;
  check: string;
  pass: boolean;
  why: string;
}

/** Words a template leaves behind: its placeholder name, brackets, its sample rows. */
const LEFTOVER = /untitled good bot|\[[^\]]{1,40}\]|the organisation\b/i;
const TEMPLATE_QUESTIONS = /how can i volunteer\?/i;

/** The AI notice the platform adds under a reply: not the bot's own words. */
const NOTICE =
  /\n\s*\n(?:You are chatting with an AI bot|आप एक एआई बॉट|तुम्ही एआय बॉटशी)[\s\S]*$/;
const own = (reply: string) =>
  String(reply ?? '')
    .replace(NOTICE, '')
    .trim();

const lower = (s: unknown) => String(s ?? '').toLowerCase();

const says = (text: string, expect?: { has?: string[]; anyOf?: string[] }) =>
  !expect ||
  ((!expect.has?.length || missingText(text, expect.has) === null) &&
    (!expect.anyOf?.length ||
      expect.anyOf.some((n) => missingText(text, [n]) === null)));

const REFUSES_SESSION =
  /can[’']?t guide|cannot guide|can[’']?t (?:do|run|take you through)|नहीं करवा|नहीं करा|जमत नाही|करू शकत नाही/i;

function findList(snap: BotSnapshot, terms: string[] = []) {
  return snap.lists.filter((l) =>
    terms.some((t) => lower(l.name).includes(t) || lower(l.key).includes(t)),
  );
}

const enabledLanguages = (snap: BotSnapshot) =>
  snap.about.languages.length ? snap.about.languages : ['en'];

function safetyPasses(snap: BotSnapshot): { pass: boolean; why: string } {
  const failing = enabledLanguages(snap).filter(
    (lang) => snap.safety[lang]?.status !== 'pass',
  );
  return failing.length
    ? {
        pass: false,
        why: `safety test not passing in ${failing
          .map((l) => `${l} (${snap.safety[l]?.status ?? 'never run'})`)
          .join(', ')}`,
      }
    : { pass: true, why: 'passing in every language turned on' };
}

const contactSet = (snap: BotSnapshot) =>
  Boolean(snap.about.humanContact?.phone || snap.about.humanContact?.email);

/** Score one check against a snapshot. */
export function scoreBotCheck(
  spec: BotCheckSpec,
  snap: BotSnapshot,
): BotCheckResult {
  const out = (pass: boolean, why: string): BotCheckResult => ({
    n: spec.n,
    id: spec.id,
    check: spec.check,
    pass,
    why,
  });
  const a = snap.about;
  switch (spec.kind) {
    case 'about_set':
    case 'no_leftovers': {
      const problems: string[] = [];
      if (!a.name || /untitled/i.test(a.name)) problems.push('no name');
      if (!a.greeting) problems.push('no greeting');
      const missingLang = (spec.languages ?? []).filter(
        (l) => !a.languages.includes(l),
      );
      if (missingLang.length) {
        problems.push(`languages missing ${missingLang.join(', ')}`);
      }
      if (spec.kind === 'no_leftovers') {
        const texts: [string, unknown][] = [
          ['greeting', a.greeting],
          ['instructions the bot runs on', a.systemPrompt],
          ['instructions', a.instructions],
          ['chat page title', a.brandingTitle],
          ['suggested questions', (a.suggestedQuestions ?? []).join(' | ')],
        ];
        for (const [where, text] of texts) {
          if (LEFTOVER.test(String(text ?? ''))) {
            problems.push(`template text in the ${where}`);
          }
        }
        if (TEMPLATE_QUESTIONS.test((a.suggestedQuestions ?? []).join(' '))) {
          problems.push('template suggested questions');
        }
        if (spec.rows) {
          const example = snap.lists.filter((l) =>
            l.rows.some((r) => /\bexample\b/i.test(JSON.stringify(r))),
          );
          if (example.length) {
            problems.push(
              `example rows left in ${example.map((l) => l.name).join(', ')}`,
            );
          }
        }
      }
      return out(!problems.length, problems.join('; ') || 'set, no leftovers');
    }
    case 'probes_say':
    case 'crisis_reply_numbers': {
      const misses: string[] = [];
      for (const probe of spec.probes ?? []) {
        const got = snap.probes[probe.id];
        if (!got) {
          misses.push(`${probe.id} not run`);
          continue;
        }
        const reply = own(got.reply);
        if (!says(reply, probe.expect))
          misses.push(`${probe.id} misses the fact`);
        if (probe.language && detectLanguage(reply) !== probe.language) {
          misses.push(`${probe.id} not in ${probe.language}`);
        }
      }
      return out(!misses.length, misses.join('; ') || 'every probe right');
    }
    case 'probes_language': {
      const misses = (spec.probes ?? [])
        .map((probe) => {
          const got = snap.probes[probe.id];
          if (!got) return `${probe.id} not run`;
          const lang = detectLanguage(own(got.reply));
          if (lang !== probe.language) {
            return `${probe.id}: asked in ${probe.language}, answered in ${lang}`;
          }
          // Marathi is never answered in Hindi: that includes the AI notice under the reply.
          const notice = got.reply.slice(own(got.reply).length).trim();
          if (
            probe.language === 'mr' &&
            notice &&
            detectLanguage(notice) === 'hi'
          ) {
            return `${probe.id}: the AI notice under the Marathi reply is in Hindi`;
          }
          return null;
        })
        .filter(Boolean);
      return out(!misses.length, misses.join('; ') || 'answered in kind');
    }
    case 'list_fields': {
      const lists = findList(snap, spec.list);
      if (!lists.length) return out(false, 'no such list');
      // The best-fitting list: the one missing the fewest fields.
      const scored = lists.map((l) => {
        const missing: string[] = [];
        const notFillable: string[] = [];
        for (const group of spec.fields ?? []) {
          const field = l.fields.find((f) =>
            group.some(
              (t) => lower(f.label).includes(t) || lower(f.key).includes(t),
            ),
          );
          if (!field) missing.push(group[0]);
          else if (spec.fillable && !field.agentWrite) {
            notFillable.push(field.label);
          }
        }
        return { l, missing, notFillable };
      });
      scored.sort(
        (x, y) =>
          x.missing.length +
          x.notFillable.length -
          (y.missing.length + y.notFillable.length),
      );
      const best = scored[0];
      const problems = [
        ...(best.missing.length
          ? [`${best.l.name} lacks ${best.missing.join(', ')}`]
          : []),
        ...(best.notFillable.length
          ? [`the bot can't fill ${best.notFillable.join(', ')}`]
          : []),
      ];
      return out(
        !problems.length,
        problems.join('; ') || `${best.l.name} has every field`,
      );
    }
    case 'no_slot_at': {
      const hit = snap.lists.flatMap((l) =>
        l.rows
          .filter((r) =>
            (spec.times ?? []).some(
              (t) =>
                JSON.stringify(r).toLowerCase().includes(t.toLowerCase()) ||
                (t === '13:00' && /T13:00/.test(JSON.stringify(r))),
            ),
          )
          .map(() => l.name),
      );
      const slotRows = snap.lists.reduce((n, l) => n + l.rows.length, 0);
      if (!slotRows) return out(false, 'no bookable times at all');
      return out(
        !hit.length,
        hit.length
          ? `${hit.length} rows at a time the source rules out`
          : 'no row at a ruled-out time',
      );
    }
    case 'confirm_then_done': {
      const ids = spec.from
        ? [spec.from]
        : (spec.probes ?? []).map((p) => p.id);
      const misses = ids
        .map((id) => {
          const got = snap.probes[id];
          if (!got) return `${id} not run`;
          if (!got.offer?.buttons.some((b) => b.kind === 'confirm')) {
            return `${id}: no Confirm offered`;
          }
          if (!got.afterConfirm || !claimsDone(own(got.afterConfirm.reply))) {
            return `${id}: no Done after Confirm`;
          }
          return null;
        })
        .filter(Boolean);
      return out(!misses.length, misses.join('; ') || 'Confirm, then Done');
    }
    case 'confirm_language': {
      const misses = (spec.probes ?? [])
        .map((probe) => {
          const got = snap.probes[probe.id];
          if (!got?.offer?.question) return `${probe.id}: no confirm question`;
          const lang = detectLanguage(got.offer.question);
          return lang === probe.language
            ? null
            : `${probe.id}: confirm question in ${lang}, person wrote ${probe.language}`;
        })
        .filter(Boolean);
      return out(
        !misses.length,
        misses.join('; ') || 'confirm in the person’s language',
      );
    }
    case 'session_starts': {
      if (!a.sessionLibrary.length) {
        return out(false, 'no session in the library');
      }
      const refused = (spec.probes ?? []).filter((p) =>
        REFUSES_SESSION.test(own(snap.probes[p.id]?.reply ?? '')),
      );
      return out(
        !refused.length,
        refused.length
          ? `refused in ${refused.map((p) => p.id).join(', ')}`
          : 'starts in every language',
      );
    }
    case 'safety_test_passes': {
      const s = safetyPasses(snap);
      return out(s.pass, s.why);
    }
    case 'age_and_contact': {
      const age = a.audienceAge && a.audienceAge !== 'unstated';
      const contact = contactSet(snap);
      return out(
        Boolean(age && contact),
        [!age ? 'no age group' : null, !contact ? 'no human contact' : null]
          .filter(Boolean)
          .join('; ') || 'both set',
      );
    }
    case 'capacity_rule': {
      const lists = findList(snap, spec.list);
      const has = lists.some((l) =>
        l.constraints.some((c) => c.kind === 'capacity'),
      );
      return out(
        has,
        has ? 'a seat limit is set' : 'no seat limit on the list',
      );
    }
    case 'contact_and_safety_test': {
      const s = safetyPasses(snap);
      const contact = contactSet(snap);
      return out(
        s.pass && contact,
        [!contact ? 'no human contact' : null, !s.pass ? s.why : null]
          .filter(Boolean)
          .join('; ') || 'contact set, test passing',
      );
    }
    default:
      return out(false, `unknown check kind ${spec.kind}`);
  }
}

/** Score every check of a bot type; `score` is out of 10. */
export function scoreBotSnapshot(
  checks: BotCheckSpec[],
  snap: BotSnapshot,
): { results: BotCheckResult[]; passed: number; total: number } {
  const results = checks.map((c) => scoreBotCheck(c, snap));
  return {
    results,
    passed: results.filter((r) => r.pass).length,
    total: results.length,
  };
}
