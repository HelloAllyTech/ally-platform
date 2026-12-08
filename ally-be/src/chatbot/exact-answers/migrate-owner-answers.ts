import { crisisByKeywords } from '../engine/emergency-keywords';
import {
  EXACT_ANSWER_LIMITS,
  type ExactAnswer,
  normalise,
  parseExactAnswers,
} from './exact-answer';

/** An owner-confirmed checkup question with the owner's answer as its facts. */
export interface OwnerAnswerCase {
  id: string;
  question: string;
  facts: unknown;
}

/**
 * OX1 §3, E17: a good bot's owner answers as exact answers, for the one-time move. Only questions
 * people ask that the owner answered (owner-origin checkup questions expecting an answer). Lines in
 * the Owner notes are not split into questions: many are answers to setup questions ("When can
 * people call? 9920805299"), which are not questions visitors ask. The notes stay as they are.
 *
 * Skipped: an empty or too-long answer, a question already taken (first one wins), and a question
 * the keyword crisis rules catch (E16).
 */
export function exactAnswersFromOwnerCases(
  cases: OwnerAnswerCase[],
  safetyPack: string | null,
): ExactAnswer[] {
  const seen = new Set<string>();
  const raw: Record<string, unknown>[] = [];
  for (const item of cases) {
    if (raw.length >= EXACT_ANSWER_LIMITS.items) break;
    const question = String(item.question ?? '').trim();
    const facts = Array.isArray(item.facts) ? item.facts : [];
    const answer = facts
      .map((f) => String(f ?? '').trim())
      .filter(Boolean)
      .join(' ');
    const key = normalise(question);
    if (
      !question ||
      !answer ||
      !key ||
      question.length > EXACT_ANSWER_LIMITS.questionChars ||
      answer.length > EXACT_ANSWER_LIMITS.answerChars ||
      seen.has(key) ||
      crisisByKeywords(question, safetyPack)
    ) {
      continue;
    }
    seen.add(key);
    raw.push({
      id: `ea_m_${item.id.replace(/-/g, '').slice(0, 10)}`,
      question,
      wordings: [],
      answers: { en: answer },
      on: true,
      origin: 'migrated',
    });
  }
  return parseExactAnswers(raw);
}

/** One good bot the move would give exact answers to. */
export interface OwnerAnswersMovePlan {
  chatbotId: string;
  name: string;
  status: string;
  /** Not a draft: it answers people now, so the move changes what they get (word for word). */
  live: boolean;
  draftId: string;
  items: ExactAnswer[];
}

type Query = (sql: string, params?: unknown[]) => Promise<any[]>;

/**
 * What `MoveOwnerAnswersToExactAnswers` writes, without writing it: the migration and the dry run
 * (`npm run exact-answers:dry-run`) share this, so the report is what the migration does. Only
 * good bots with no exact answers yet, in either place.
 */
export async function planOwnerAnswersMove(
  query: Query,
): Promise<OwnerAnswersMovePlan[]> {
  const bots = (await query(`
    SELECT c.id, c.name, c.status, c.safety_pack AS "safetyPack", d.id AS "draftId"
      FROM chatbots c
      JOIN bot_drafts d ON d.chatbot_id = c.id
     WHERE NOT EXISTS (SELECT 1 FROM chatbot_exact_answers e WHERE e.chatbot_id = c.id)
       AND d.draft_config->'exactAnswers' IS NULL
       AND EXISTS (
         SELECT 1 FROM chatbot_checkup_cases k
          WHERE k.chatbot_id = c.id AND k.origin = 'owner' AND k.expect = 'answer'
            AND k.confirmed AND k.status = 'active' AND k.deleted_at IS NULL)
     ORDER BY c.name ASC
  `)) as {
    id: string;
    name: string;
    status: string;
    safetyPack: string | null;
    draftId: string;
  }[];
  const plans: OwnerAnswersMovePlan[] = [];
  for (const bot of bots) {
    const cases = (await query(
      `SELECT id, question, facts FROM chatbot_checkup_cases
        WHERE chatbot_id = $1 AND origin = 'owner' AND expect = 'answer'
          AND confirmed AND status = 'active' AND deleted_at IS NULL
        ORDER BY "createdAt" ASC`,
      [bot.id],
    )) as OwnerAnswerCase[];
    const items = exactAnswersFromOwnerCases(cases, bot.safetyPack);
    if (!items.length) continue;
    plans.push({
      chatbotId: bot.id,
      name: bot.name,
      status: bot.status,
      live: bot.status !== 'draft',
      draftId: bot.draftId,
      items,
    });
  }
  return plans;
}

/** The dry run's report, in plain lines. Live good bots in full; drafts as one count. */
export function dryRunReport(
  plans: OwnerAnswersMovePlan[],
  options: { all?: boolean; first?: number } = {},
): string {
  const first = options.first ?? 3;
  const live = plans.filter((p) => p.live);
  const drafts = plans.filter((p) => !p.live);
  const answers = (list: OwnerAnswersMovePlan[]) =>
    list.reduce((n, p) => n + p.items.length, 0);
  const lines = [
    'Moving owner answers to exact answers: DRY RUN, nothing written.',
    '',
    `Live good bots: ${live.length}, exact answers: ${answers(live)}.`,
    `Draft good bots: ${drafts.length}, exact answers: ${answers(drafts)}.`,
  ];
  for (const plan of options.all ? plans : live) {
    lines.push(
      '',
      `${plan.name} (${plan.chatbotId}, ${plan.status}): ${plan.items.length} exact answer${
        plan.items.length === 1 ? '' : 's'
      }`,
    );
    for (const item of plan.items.slice(0, first)) {
      lines.push(`  - ${item.question}`);
    }
    if (plan.items.length > first) {
      lines.push(`  … and ${plan.items.length - first} more`);
    }
  }
  return lines.join('\n');
}
