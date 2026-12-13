import type { ExactAnswer } from '../../chatbot/exact-answers/exact-answer';
import { OWNER_ANSWERS_TAG } from '../../knowledge-base/constants/owner-answers';

/**
 * RX1 B3 (`docs/agents-v2/rx1/family-B.md`, cause B3, route a): the owner's exact answers as a
 * document the assistant searches. An exact answer is sent word for word only when a message
 * matches its question or an approved wording; any other way of asking ("parking hai kya clinic
 * ke paas?") went to the assistant, which had never seen the answer and declined.
 *
 * A document of its own, not lines added to Owner notes: Owner notes' text is the live value the
 * working copy's three-way merge compares, so answers written there would read as an owner edit.
 *
 * One line per answer that is on (each line is its own passage, `linePerFact`): the question, the
 * other wordings the owner approved, and the English answer, ending in a full stop so the pasted
 * text reader never takes a line for a heading. The word-for-word match still runs first.
 */

export const OWNER_ANSWERS_TITLE = 'Your answers';
export { OWNER_ANSWERS_TAG };

/** Wordings named in a passage, at most: more only dilutes it. */
const MAX_WORDINGS = 4;

const oneLine = (text: string): string => text.replace(/\s+/g, ' ').trim();

export function ownerAnswersText(answers: ExactAnswer[]): string {
  return answers
    .filter((a) => a.on && a.question?.trim() && a.answers?.en?.trim())
    .map((a) => {
      const wordings = (a.wordings ?? [])
        .map(oneLine)
        .filter(Boolean)
        .slice(0, MAX_WORDINGS);
      const also = wordings.length
        ? ` (Also asked: ${wordings.join(' / ')})`
        : '';
      const answer = oneLine(a.answers.en);
      const ended = /[.!?]$/.test(answer) ? answer : `${answer}.`;
      return `Q: ${oneLine(a.question)}${also} A: ${ended}`;
    })
    .join('\n');
}
