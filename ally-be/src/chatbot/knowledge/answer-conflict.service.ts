import { Injectable, Optional } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { LoggerService } from '../../logger/logger.service';
import { LlmCompletionService } from '../../llm-agent/service/llm-completion.service';
import { WaUnansweredReason } from '../../whatsapp/enum/whatsapp.enum';

export interface ConflictPassage {
  documentId: string;
  text: string;
  title?: string | null;
}

export type ConflictReason =
  | 'phone'
  | 'email'
  | 'amount'
  | 'hours'
  | 'address'
  | 'judge';

export interface ConflictResult {
  conflict: boolean;
  /** The two passages that disagree (from different documents), when `conflict`. */
  passages: ConflictPassage[];
  reason: ConflictReason | null;
  /**
   * FX1 C3: the two values that disagree, as each passage writes them ("C-544", "J-93"), when the
   * check compared the kind the question asked for. The reply then gives both.
   */
  values?: [string, string];
}

/** The AI task registry row of the optional judge. */
export const CONFLICT_JUDGE_TASK_ID = 'knowledge-conflict-judge';

const PHONE = /(?:\+?\d[\d\s().-]{8,}\d)/g;
const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
/** Money: a currency mark next to a number. */
const AMOUNT =
  /(?:₹|rs\.?|inr|\$|usd|€|£)\s?(\d[\d,]*(?:\.\d+)?)|(\d[\d,]*(?:\.\d+)?)\s?(?:rupees|rs|inr|dollars)/gi;

/** "10 am", "6:30pm": times of day, for hours. */
const TIME = /\b(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm)\b/gi;
/** A plot or building number in an address ("C-544", "J-93"). */
const PLOT = /\b[A-Z]{1,2}-\d{1,4}\b/g;

/** FX1 C3: what a question asks for, so only that kind of value is compared. */
export type AskedKind = 'amount' | 'contact' | 'hours' | 'address';
const ASKS: ReadonlyArray<[AskedKind, RegExp]> = [
  [
    'amount',
    /\b(?:price|prices|cost|costs|fee|fees|charge|charges|rate|rates|how much|free|pay|kitna|kitne|kitni|paisa|rupees?)\b|₹|कितन|शुल्क|कीमत|फ़ीस|फीस/i,
  ],
  [
    'contact',
    /\b(?:phone|number|call|contact|e-?mail|whats\s?app|reach|helpline number)\b|नंबर|फ़ोन|फोन|संपर्क/i,
  ],
  // RX1 J3: the organisation's opening hours, not "when" or "what time" of an event: two camps on
  // two dates are two answers, not two sources disagreeing.
  [
    'hours',
    /\b(?:hours|timings?|open|opens|opening|close|closes|closing|samay|khul\w*|band)\b|समय|खुल|बंद/i,
  ],
  [
    'address',
    /\b(?:address|where|send it|located|location|kahan|pata)\b|कहाँ|कहां|पता/i,
  ],
];
export function askedKinds(question: string): AskedKind[] {
  return ASKS.filter(([, re]) => re.test(question ?? '')).map(([k]) => k);
}

function valuesOf(text: string) {
  const phones = new Set(
    (text.match(PHONE) ?? [])
      .map((p) => p.replace(/\D/g, ''))
      .filter((d) => d.length >= 10 && d.length <= 13)
      .map((d) => d.slice(-10)),
  );
  const emails = new Set((text.match(EMAIL) ?? []).map((e) => e.toLowerCase()));
  const amounts = new Set<string>();
  for (const m of text.matchAll(AMOUNT)) {
    const v = (m[1] ?? m[2] ?? '').replace(/,/g, '');
    if (v) amounts.add(String(Number(v)));
  }
  const hours = new Set<string>();
  for (const m of text.matchAll(TIME)) {
    hours.add(`${Number(m[1])}:${m[2] ?? '00'}${m[3].toLowerCase()}`);
  }
  const plots = new Set((text.match(PLOT) ?? []).map((p) => p.toUpperCase()));
  return { phones, emails, amounts, hours, plots };
}

type Values = ReturnType<typeof valuesOf>;
const KINDS: Record<
  AskedKind,
  Array<[Exclude<ConflictReason, 'judge'>, keyof Values]>
> = {
  amount: [['amount', 'amounts']],
  contact: [
    ['phone', 'phones'],
    ['email', 'emails'],
  ],
  hours: [['hours', 'hours']],
  address: [['address', 'plots']],
};

/** How a value reads in the passage ("C-544", "₹500", "+91 98765 43210"). */
function written(text: string, key: keyof Values, value: string): string {
  if (key === 'phones') {
    return (
      (text.match(PHONE) ?? [])
        .find((p) => p.replace(/\D/g, '').endsWith(value))
        ?.trim() ?? value
    );
  }
  if (key === 'amounts') {
    for (const m of text.matchAll(AMOUNT)) {
      const v = (m[1] ?? m[2] ?? '').replace(/,/g, '');
      if (v && String(Number(v)) === value) return m[0].trim();
    }
  }
  if (key === 'hours') {
    for (const m of text.matchAll(TIME)) {
      if (`${Number(m[1])}:${m[2] ?? '00'}${m[3].toLowerCase()}` === value) {
        return m[0].trim();
      }
    }
  }
  return value;
}

/**
 * FX1 C3 (approved 3 Dec): a conflict only on the kind of value the question asks for, and only
 * when the reply states one: a value in the reply that one passage gives, while a passage from
 * another document gives a different value of that kind and not the reply's. Never on the
 * crisis helpline numbers (`exclude`): those come only from the confirmed helpline setting.
 */
export function askedConflict(
  passages: ConflictPassage[],
  question: string,
  reply: string,
  exclude: string[] = [],
): ConflictResult {
  const none = { conflict: false, passages: [], reason: null };
  const kinds = askedKinds(question);
  if (!kinds.length) return none;
  const excluded = new Set(
    exclude.map((p) => p.replace(/\D/g, '').slice(-10)).filter(Boolean),
  );
  const said = valuesOf(reply);
  const vals = passages.map((p) => valuesOf(p.text));
  for (const kind of kinds) {
    for (const [reason, key] of KINDS[kind]) {
      const stated = [...said[key]].filter((v) => !excluded.has(v));
      for (const value of stated) {
        const i = vals.findIndex((v) => v[key].has(value));
        if (i < 0) continue;
        for (let j = 0; j < passages.length; j += 1) {
          if (j === i || passages[j].documentId === passages[i].documentId)
            continue;
          const theirs = [...vals[j][key]].filter((v) => !excluded.has(v));
          if (!theirs.length || theirs.includes(value)) continue;
          // The reply already gives the other value too ("C-544 … or J-93"): nothing to add.
          if (theirs.every((v) => said[key].has(v))) continue;
          return {
            conflict: true,
            passages: [passages[i], passages[j]],
            reason,
            values: [
              written(passages[i].text, key, value),
              written(passages[j].text, key, theirs[0]),
            ],
          };
        }
      }
    }
  }
  return none;
}

const disjoint = (a: Set<string>, b: Set<string>) =>
  a.size > 0 && b.size > 0 && [...a].every((v) => !b.has(v));

/**
 * The free check: two passages from different documents that each give a phone number, an email
 * or an amount, with none in common. Pure.
 */
export function heuristicConflict(passages: ConflictPassage[]): ConflictResult {
  for (let i = 0; i < passages.length; i += 1) {
    for (let j = i + 1; j < passages.length; j += 1) {
      const a = passages[i];
      const b = passages[j];
      if (a.documentId === b.documentId) continue;
      const va = valuesOf(a.text);
      const vb = valuesOf(b.text);
      const reason: ConflictReason | null = disjoint(va.phones, vb.phones)
        ? 'phone'
        : disjoint(va.emails, vb.emails)
          ? 'email'
          : disjoint(va.amounts, vb.amounts)
            ? 'amount'
            : null;
      if (reason) return { conflict: true, passages: [a, b], reason };
    }
  }
  return { conflict: false, passages: [], reason: null };
}

/**
 * Conflict handling at answer time (stage 5). Given the top passages for a question, says
 * whether two from different documents contradict each other: the free heuristic first, then,
 * only when asked, a model judge on the top pair. A conflict is stored as an owner question in
 * the unanswered queue (`reason = 'conflict'`), so the owner fixes the sources.
 *
 * Not wired into the engine: see the stage 5 notes for where it is called.
 */
@Injectable()
export class AnswerConflictService {
  private readonly logger = LoggerService.getInstance(
    AnswerConflictService.name,
  );

  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    @Optional() private readonly llm?: LlmCompletionService,
  ) {}

  async detect(
    question: string,
    passages: ConflictPassage[],
    options: {
      useJudge?: boolean;
      /** FX1 C3: the reply; with it, only what the question asks for and the reply states. */
      reply?: string;
      /** FX1 C3: the crisis helpline numbers, never compared. */
      exclude?: string[];
    } = {},
  ): Promise<ConflictResult> {
    const top = passages.slice(0, 5);
    const quick =
      options.reply !== undefined
        ? askedConflict(top, question, options.reply, options.exclude)
        : heuristicConflict(top);
    if (quick.conflict || !options.useJudge || !this.llm) return quick;
    const first = top[0];
    const other = top.find((p) => p.documentId !== first?.documentId);
    if (!first || !other) return quick;
    try {
      const result = await this.llm.complete({
        taskId: CONFLICT_JUDGE_TASK_ID,
        task: null,
        system:
          'Two passages from different documents were found for a question. Do they give contradicting facts on what the ' +
          'question asks (different hours, prices, numbers, addresses, rules)? Answer JSON only: {"conflict": true|false}.',
        prompt: `Question: ${question.slice(0, 500)}\n\nPassage A:\n${first.text.slice(0, 2000)}\n\nPassage B:\n${other.text.slice(0, 2000)}`,
        maxTokens: 60,
        jsonMode: true,
        timeoutMs: 10_000,
      });
      const parsed = JSON.parse(result.text || '{}') as { conflict?: unknown };
      return parsed.conflict === true
        ? { conflict: true, passages: [first, other], reason: 'judge' }
        : quick;
    } catch (error) {
      this.logger.warn(
        `Conflict judge unavailable: ${error instanceof Error ? error.message : 'unknown error'}`,
      );
      return quick;
    }
  }

  /**
   * Store a conflict as an owner question on the unanswered queue. Once per person message
   * (the queue's unique message id); false when that message already has an entry.
   */
  async recordConflict(input: {
    conversationId: string;
    messageId: string;
    question: string;
    language?: string | null;
    result: ConflictResult;
  }): Promise<boolean> {
    if (!input.result.conflict) return false;
    const rows = (await this.dataSource.query(
      `INSERT INTO wa_unanswered_questions
         (message_id, conversation_id, question_text, language, reason, hit_count, status, linked_document_id, resolution_note)
       VALUES ($1, $2, $3, $4, $5, 1, 'open', $6, $7)
       ON CONFLICT (message_id) DO NOTHING
       RETURNING id`,
      [
        input.messageId,
        input.conversationId,
        input.question.slice(0, 2000),
        input.language ?? null,
        WaUnansweredReason.CONFLICT,
        input.result.passages[0]?.documentId ?? null,
        // COPY: needs approval
        `Two of your sources disagree (${input.result.reason}): ${input.result.passages
          .map((p) => p.title || p.documentId)
          .join(' and ')}. Fix one so the good bot can answer.`,
      ],
    )) as unknown[];
    return Array.isArray(rows) && rows.length > 0;
  }
}
