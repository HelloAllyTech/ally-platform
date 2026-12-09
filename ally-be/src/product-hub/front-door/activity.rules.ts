import type { HubEventKind } from './hub-events';

/**
 * The activity log's lines (chunk 10c): one short, plain sentence per inbox event, built in code
 * from the event's ids and labels. Never shows free text, never decides anything.
 */

const STATE_LABEL: Record<string, string> = {
  not_started: 'Not started',
  in_interview: 'In interview',
  opportunity: 'Opportunity',
  closed: 'Closed',
};

const str = (v: unknown) => (typeof v === 'string' ? v : '');

export function activityLine(
  kind: HubEventKind,
  payload: Record<string, unknown>,
): string {
  switch (kind) {
    case 'idea_created':
      return payload.source === 'old_roadmap'
        ? `Copied from the old Roadmap${payload.code ? ` (${str(payload.code)})` : ''}`
        : 'Idea written';
    case 'idea_state_changed':
      return `Moved to ${STATE_LABEL[str(payload.to)] ?? str(payload.to)}`;
    case 'interview_started':
      return payload.pass === 'deep'
        ? 'Interview pass started (research first)'
        : 'Interview pass started';
    case 'interview_finished':
      return payload.status === 'budget_spent'
        ? 'Interview pass stopped at its budget'
        : 'Interview pass finished';
    case 'interview_failed':
      return 'Interview pass failed';
    case 'question_asked':
      return 'Question asked';
    case 'question_answered':
      return payload.status === 'not_sure' || payload.move === 'not_sure'
        ? 'Question answered "Not sure"'
        : payload.status === 'skipped' || payload.move === 'skipped'
          ? 'Question skipped'
          : 'Question answered';
    case 'question_passed':
      return 'Question passed on';
    case 'question_sent_back':
      return 'Question sent back';
    case 'check_met':
      return `Check met${payload.criterionKey ? `: ${str(payload.criterionKey).replace(/_/g, ' ')}` : ''}`;
    case 'piece_locked':
      return 'Piece locked';
    case 'piece_reopened':
      return 'Piece reopened';
    case 'bet_decision_raised':
      return 'Decision raised: outside the strategy bets';
    case 'bet_decision_decided':
      return payload.status === 'accepted'
        ? 'Decision made: go ahead outside the bets'
        : 'Decision made';
    case 'opportunity_generated':
      return payload.how === 'returned'
        ? `Back on the Roadmap${payload.code ? ` as ${str(payload.code)}` : ''}`
        : `Became an Opportunity${payload.code ? `: ${str(payload.code)}` : ''}`;
    case 'leader_chosen':
      return payload.changed ? 'Leader changed' : 'Leader chosen';
    case 'old_roadmap_refresh':
      return 'Old Roadmap refreshed';
    default:
      return 'Something happened';
  }
}
