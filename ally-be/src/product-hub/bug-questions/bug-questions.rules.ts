import {
  DECISION_CARD_LIMITS,
  type NewDecisionCard,
} from '../decision-cards/decision-cards.rules';
import { hubPaths } from '../front-door/front-door.rules';

/** "Looks like a bug" (12-25, owner), as pure rules: the card, and who is asked first. */
export const BUG_QUESTION_SOURCE = 'hub_bug_question';
export const REPORT_BUG = 'report';
export const NOT_A_BUG = 'not_bug';

export interface BugNote {
  id: string;
  source: string;
  authorUserId: number | null;
  authorName: string | null;
  body: string;
}

/**
 * Whose note it is: the first one a person wrote, whose words the card shows and the report files.
 * A group of agents' notes only is about its first note.
 */
export const leadNote = (notes: BugNote[]): BugNote | undefined =>
  notes.find((n) => n.source === 'person' && n.authorUserId != null) ??
  notes[0];

export const cardRef = (questionId: string, userId: number) =>
  `${questionId}:${userId}`;
export const questionOfRef = (ref: string) => ref.split(':')[0];

const clip = (s: string, n: number) =>
  s.length > n ? `${s.slice(0, n - 1)}…` : s;

/** The question as one person's card. Neither answer is recommended: only they can tell. */
export function bugCard(
  questionId: string,
  notes: BugNote[],
  recipientUserId: number,
): NewDecisionCard {
  const lead = leadNote(notes)!;
  const mine = (n: BugNote) =>
    n.source === 'person' && n.authorUserId === recipientUserId;
  const L = DECISION_CARD_LIMITS;
  // An agent's note has no page of its own; the feed is where notes are.
  const people = [lead, ...notes.filter((n) => n !== lead)].filter(
    (n) => n.source === 'person',
  );
  const sources = people.slice(0, L.sources.max).map((n) => ({
    label: mine(n)
      ? 'Your note'
      : clip(`${n.authorName ?? 'Someone'}'s note`, L.sourceLabel.max),
    url: hubPaths.note(n.id),
  }));
  return {
    source: BUG_QUESTION_SOURCE,
    externalRef: cardRef(questionId, recipientUserId),
    recipientUserId,
    title: mine(lead)
      ? 'Your note looks like a bug. Report it?'
      : 'This note looks like a bug. Report it?',
    context: clip(lead.body.trim(), L.context.max),
    format: 'yes_no',
    options: [
      {
        key: REPORT_BUG,
        label: 'Report bug',
        consequence: 'It goes to Bug Hunter, like Report a bug on Ideas.',
      },
      {
        key: NOT_A_BUG,
        label: 'Not a bug',
        consequence:
          "It stays with the other notes, and you won't be asked again.",
      },
    ],
    sources: sources.length
      ? sources
      : [{ label: 'PM Agent', url: '/pm-agent' }],
    priority: 'normal',
  };
}
