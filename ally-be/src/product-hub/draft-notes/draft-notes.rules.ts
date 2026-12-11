/**
 * Revamp R6 (owner, 12-11): anyone with the Hub may open an idea's draft PRD once it is In
 * interview or an Opportunity, and comment or ask the Hub in its margin; the board already shows
 * every In interview idea team-wide. Only the owner answers its questions, edits it and makes it an
 * Opportunity. A Not started, closed or archived idea stays its owner's.
 */
export function canReadIdea(
  idea: { ownerUserId: number; state: string; archivedAt?: Date | null },
  userId: number,
): boolean {
  if (Number(idea.ownerUserId) === userId) return true;
  if (idea.archivedAt) return false;
  return idea.state === 'in_interview' || idea.state === 'opportunity';
}

export const DRAFT_NOTE_LIMITS = {
  BODY_MAX: 4000,
  QUOTE_MAX: 1000,
  /** A Hub answer still working after this was cut (a deploy, a crash): it shows as failed. */
  STALE_WORKING_MS: 5 * 60 * 1000,
} as const;

/** The words the Hub agent gets: where the text sits, the text, then the question. */
export function hubQuestion(input: {
  title: string;
  ideaId: string;
  section: string | null;
  quote: string | null;
  body: string;
}): string {
  const where = input.section ? `, section "${input.section}"` : '';
  const about = input.quote ? ` about the text "${input.quote}"` : '';
  return `In the draft PRD of the idea "${input.title}" (idea ${input.ideaId})${where}, someone asks${about}: ${input.body}`;
}
