import type { EntityManager } from 'typeorm';
import {
  optInSwitchFromEnv,
  OPT_IN_SWITCHES,
} from 'src/chatbot/safety/switches';
import { routerJob } from 'src/llm/router/router-table.constants';
import type { CapPeriod, CapSubject } from '../entity/spend-cap.entity';
import type {
  CapSpendPeriod,
  CapSpendSubject,
} from '../entity/cap-spend.entity';
import { DEFAULT_CHATBOT_TIME_ZONE, localDay } from '../util/credit-periods';

/**
 * MESH2: caps on top of CR4's ledger. One counter table (`cap_spend`, shaped like
 * `end_person_spend`) and one caps table (`spend_caps`). Everything here runs inside the ledger's
 * own transactions: `reserve()` holds a run's estimate against each cap that applies, settlement
 * charges every counter, `releaseRow` gives back what a run did not use.
 *
 * - Account caps (month, quarter) count every charge on the account: building, testing, the
 *   copilot and every bot's customers. Asia/Kolkata (accounts have no zone).
 * - Bot caps (month, conversation ceiling) count the bot's customer spend only, so a builder can
 *   always test a bot that hit its cap. The bot's own time zone.
 * - Both count the COST, whoever pays it: on the builder's own key nothing is charged to credits,
 *   but the caps still hold. Ally-paid work never counts.
 *
 * Behind `MESH_WALLET_ENABLED`: off, nothing here runs and the ledger is exactly CR4's.
 */

/** MESH2's switch, read on every call (off by default). */
export function walletEnabled(
  env: Record<string, string | undefined> = process.env,
): boolean {
  return optInSwitchFromEnv(OPT_IN_SWITCHES.meshWallet, env);
}

/** The zone account caps are counted in (accounts have none; the chatbot default). */
export const ACCOUNT_CAP_TIME_ZONE = DEFAULT_CHATBOT_TIME_ZONE;

/** A conversation's ceiling has one period: its whole life. */
export const CONVERSATION_PERIOD_START = '1970-01-01';

/** Why a cap refused a run (added to the ledger's CreditBlockReason). */
export type CapBlockReason = 'account_cap' | 'bot_cap' | 'conversation_cap';

/** The month and quarter `at` falls in, in `zone`, as their first days. */
export function capPeriodStarts(
  at: Date,
  zone?: string | null,
): { month: string; quarter: string } {
  const day = localDay(at, zone);
  const month = Number(day.slice(5, 7));
  const quarterMonth = String(month - ((month - 1) % 3)).padStart(2, '0');
  return {
    month: `${day.slice(0, 8)}01`,
    quarter: `${day.slice(0, 5)}${quarterMonth}-01`,
  };
}

/** One counter a run touches, as stored in the reservation's `periods` (kind `cap`). */
export interface CapPeriodHeld {
  kind: 'cap';
  subject: CapSpendSubject;
  id: string;
  period: CapSpendPeriod;
  start: string;
}

export interface CapsInput {
  accountId: string;
  chatbotId?: string | null;
  conversationId?: string | null;
  /** A customer's turn (bot caps apply); building and testing count only toward the account. */
  customer: boolean;
  /** The bot's zone, for its month. */
  timeZone?: string | null;
  at: Date;
}

export interface CapRow {
  subjectType: CapSubject;
  periodKind: CapPeriod;
  capMicros: number;
}

/** The caps set for an account and a bot. */
export async function capsFor(
  manager: EntityManager,
  accountId: string,
  chatbotId: string | null | undefined,
): Promise<CapRow[]> {
  const rows: Array<Record<string, any>> = await manager.query(
    `SELECT subject_type, period_kind, cap_micros FROM spend_caps
      WHERE (subject_type = 'account' AND subject_id = $1)
         OR (subject_type = 'bot' AND subject_id = $2)`,
    [accountId, chatbotId ?? null],
  );
  return rows.map((r) => ({
    subjectType: r.subject_type,
    periodKind: r.period_kind,
    capMicros: Number(r.cap_micros),
  }));
}

/** Every counter a run or a charge touches, capped or not (charges count them all). */
export function countersFor(input: CapsInput): CapPeriodHeld[] {
  const account = capPeriodStarts(input.at, ACCOUNT_CAP_TIME_ZONE);
  const counters: CapPeriodHeld[] = [
    {
      kind: 'cap',
      subject: 'account',
      id: input.accountId,
      period: 'month',
      start: account.month,
    },
    {
      kind: 'cap',
      subject: 'account',
      id: input.accountId,
      period: 'quarter',
      start: account.quarter,
    },
  ];
  if (input.customer && input.chatbotId) {
    counters.push({
      kind: 'cap',
      subject: 'bot',
      id: input.chatbotId,
      period: 'month',
      start: capPeriodStarts(input.at, input.timeZone).month,
    });
    if (input.conversationId) {
      counters.push({
        kind: 'cap',
        subject: 'conversation',
        id: input.conversationId,
        period: 'all',
        start: CONVERSATION_PERIOD_START,
      });
    }
  }
  return counters;
}

/** The cap that limits a counter, if one is set. */
function capOf(counter: CapPeriodHeld, caps: CapRow[]): number | null {
  const match = caps.find((cap) =>
    counter.subject === 'account'
      ? cap.subjectType === 'account' && cap.periodKind === counter.period
      : counter.subject === 'bot'
        ? cap.subjectType === 'bot' && cap.periodKind === 'month'
        : cap.subjectType === 'bot' && cap.periodKind === 'conversation',
  );
  return match ? match.capMicros : null;
}

const REASON: Record<CapSpendSubject, CapBlockReason> = {
  account: 'account_cap',
  bot: 'bot_cap',
  conversation: 'conversation_cap',
};

/**
 * Hold `estimate` against every capped counter for this run, each with one conditional UPDATE, so
 * concurrent turns can't all pass. Returns what it held, or the reason it refused (the caller rolls
 * the transaction back). Uncapped counters are not held: there's nothing to protect.
 */
export async function holdCaps(
  manager: EntityManager,
  input: CapsInput,
  estimate: number,
): Promise<{ held: CapPeriodHeld[] } | { refused: CapBlockReason }> {
  const caps = await capsFor(manager, input.accountId, input.chatbotId);
  if (!caps.length) return { held: [] };
  const held: CapPeriodHeld[] = [];
  for (const counter of countersFor(input)) {
    const cap = capOf(counter, caps);
    if (cap === null) continue;
    await manager.query(
      `INSERT INTO cap_spend (subject_type, subject_id, period_kind, period_start, chatbot_id)
       VALUES ($1, $2, $3, $4, $5) ON CONFLICT DO NOTHING`,
      [
        counter.subject,
        counter.id,
        counter.period,
        counter.start,
        counter.subject === 'account' ? null : (input.chatbotId ?? null),
      ],
    );
    const rows = await manager.query(
      `UPDATE cap_spend SET reserved_micros = reserved_micros + $5, updated_at = now()
        WHERE subject_type = $1 AND subject_id = $2 AND period_kind = $3 AND period_start = $4
          AND spent_micros + reserved_micros + $5 <= $6
        RETURNING subject_id`,
      [
        counter.subject,
        counter.id,
        counter.period,
        counter.start,
        estimate,
        cap,
      ],
    );
    if (!returnedRows(rows).length) return { refused: REASON[counter.subject] };
    held.push(counter);
  }
  return { held };
}

/**
 * Charge `cost` to every counter of a recorded event, in the period the event happened in (so the
 * nightly rebuild sets exactly the same rows from `usage_events`). Counters are kept whether or
 * not a cap is set, so a cap set mid-month counts what was already spent. A run's hold is given
 * back whole when the run ends (`releaseCaps`), never here.
 */
export async function chargeCaps(
  manager: EntityManager,
  input: CapsInput,
  cost: number,
): Promise<void> {
  for (const counter of countersFor(input)) {
    await manager.query(
      `INSERT INTO cap_spend (subject_type, subject_id, period_kind, period_start, chatbot_id, spent_micros)
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (subject_type, subject_id, period_kind, period_start) DO UPDATE SET
         spent_micros = cap_spend.spent_micros + EXCLUDED.spent_micros,
         updated_at = now()`,
      [
        counter.subject,
        counter.id,
        counter.period,
        counter.start,
        counter.subject === 'account' ? null : (input.chatbotId ?? null),
        cost,
      ],
    );
  }
}

/**
 * Every cap counter computed from its rows: events (spent) and live reservations (reserved). The
 * same rules as `countersFor` and settlement: account rows count every charge on the account (the
 * cost on an own key, nothing for Ally-paid safety), bot and conversation rows only customer
 * turns. Events of the last 200 days (a quarter's worth, and then some).
 */
export const CAP_COMPUTED = `
  WITH base AS (
    SELECT e."payerAccountId" AS account_id, e."chatbotId" AS chatbot_id, e."createdAt" AS at,
           coalesce(e."conversationId", r.conversation_id) AS conversation_id,
           CASE WHEN e.funding = 'ally' THEN 0
                WHEN e."keySource" = 'own' THEN coalesce(e."costMicros", 0)
                ELSE coalesce(e."chargedMicros", e."costMicros", 0) END AS cost,
           coalesce(r.funding = 'budget',
                    e.channel IN ('whatsapp', 'bot_page', 'bubble') AND e."chatbotId" IS NOT NULL) AS customer,
           c.settings->>'timeZone' AS zone
      FROM usage_events e
      LEFT JOIN credit_reservations r ON r.run_id = e."runId"
      LEFT JOIN chatbots c ON c.id = e."chatbotId"
     WHERE e."payerAccountId" IS NOT NULL
  ), recent AS (
    SELECT *, at AT TIME ZONE 'UTC' AT TIME ZONE '${DEFAULT_CHATBOT_TIME_ZONE}' AS local_account,
           at AT TIME ZONE 'UTC' AT TIME ZONE coalesce(
             (SELECT z.name FROM pg_timezone_names z WHERE z.name = zone LIMIT 1),
             '${DEFAULT_CHATBOT_TIME_ZONE}') AS local_bot
      FROM base WHERE at >= now() - interval '200 days'
  ), spent AS (
    SELECT 'account' AS subject_type, account_id::text AS subject_id, 'month' AS period_kind,
           date_trunc('month', local_account)::date AS period_start, NULL::uuid AS chatbot_id, cost FROM recent
    UNION ALL
    SELECT 'account', account_id::text, 'quarter', date_trunc('quarter', local_account)::date, NULL::uuid, cost FROM recent
    UNION ALL
    SELECT 'bot', chatbot_id::text, 'month', date_trunc('month', local_bot)::date, chatbot_id, cost
      FROM recent WHERE customer AND chatbot_id IS NOT NULL
    UNION ALL
    -- A conversation's ceiling is its whole life: every event of a conversation seen lately.
    SELECT 'conversation', conversation_id, 'all', DATE '${CONVERSATION_PERIOD_START}', chatbot_id, cost
      FROM base WHERE customer AND chatbot_id IS NOT NULL AND conversation_id IN (
        SELECT conversation_id FROM recent WHERE customer AND conversation_id IS NOT NULL)
  ), spent_sum AS (
    SELECT subject_type, subject_id, period_kind, period_start,
           (array_agg(chatbot_id) FILTER (WHERE chatbot_id IS NOT NULL))[1] AS chatbot_id,
           sum(cost) AS spent_c
      FROM spent GROUP BY 1, 2, 3, 4
  ), held AS (
    SELECT p->>'subject' AS subject_type, p->>'id' AS subject_id, p->>'period' AS period_kind,
           (p->>'start')::date AS period_start, sum(r.reserved_micros) AS reserved_c
      FROM credit_reservations r, jsonb_array_elements(coalesce(r.periods, '[]'::jsonb)) p
     WHERE r.state = 'reserved' AND p->>'kind' = 'cap'
     GROUP BY 1, 2, 3, 4
  ), stored AS (
    -- Rows the window covers: a period that started in it, or a conversation seen in it.
    SELECT * FROM cap_spend
     WHERE (period_kind <> 'all' AND period_start >= (now() - interval '200 days')::date)
        OR (period_kind = 'all' AND updated_at >= now() - interval '200 days')
  )
  SELECT coalesce(s.subject_type, h.subject_type, c.subject_type) AS subject_type,
         coalesce(s.subject_id, h.subject_id, c.subject_id) AS subject_id,
         coalesce(s.period_kind, h.period_kind, c.period_kind) AS period_kind,
         coalesce(s.period_start, h.period_start, c.period_start) AS period_start,
         coalesce(s.chatbot_id, c.chatbot_id) AS chatbot_id,
         coalesce(c.spent_micros, 0) AS spent, coalesce(s.spent_c, 0) AS spent_c,
         coalesce(c.reserved_micros, 0) AS reserved, coalesce(h.reserved_c, 0) AS reserved_c
    FROM spent_sum s
    FULL JOIN held h USING (subject_type, subject_id, period_kind, period_start)
    FULL JOIN stored c USING (subject_type, subject_id, period_kind, period_start)
`;

/** Give back what a run held and didn't use. */
export async function releaseCaps(
  manager: EntityManager,
  periods: Array<Record<string, any>>,
  leftover: number,
): Promise<void> {
  for (const period of periods) {
    if (period.kind !== 'cap') continue;
    await manager.query(
      `UPDATE cap_spend SET reserved_micros = greatest(0, reserved_micros - $5), updated_at = now()
        WHERE subject_type = $1 AND subject_id = $2 AND period_kind = $3 AND period_start = $4`,
      [period.subject, period.id, period.period, period.start, leftover],
    );
  }
}

/** The held cap periods recorded on a reservation. */
export function heldCapsOf(
  periods: Array<Record<string, any>> | null | undefined,
): CapPeriodHeld[] {
  return ((periods ?? []) as CapPeriodHeld[]).filter((p) => p.kind === 'cap');
}

/**
 * MESH2 decision 1: on an account that pays with its own key, crisis and safety checks run on
 * Ally's key and Ally pays for them, whatever the builder's key does.
 */
export function isSafetyCharge(kind: string, task: string | null): boolean {
  if (kind === 'crisis_check' || kind === 'crisis_check_blocked') return true;
  const job = routerJob(task);
  return Boolean(job?.crisis || job?.safety);
}

/**
 * MESH2: the share of OpenRouter's fee on Ally-credit calls (decision 2: passed on at cost, no
 * margin). OpenRouter charges no markup on tokens but takes 5.5% on card top-ups.
 */
export const OPENROUTER_FEE = 0.055;

const returnedRows = (result: unknown): unknown[] =>
  Array.isArray(result) && Array.isArray(result[0])
    ? (result[0] as unknown[])
    : Array.isArray(result)
      ? result
      : [];
