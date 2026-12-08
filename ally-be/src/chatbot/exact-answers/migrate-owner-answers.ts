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
