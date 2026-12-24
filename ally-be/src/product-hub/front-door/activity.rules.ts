import type { OpportunityEventKind } from '../opportunities/opportunities.constants';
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

/**
 * Hub-fixes 12-10: an Opportunity's own lifecycle (`product_hub_opportunity_events`) and its PRD
 * versions (`product_hub_prd_versions`) join its activity log. Generated, returned and leader
 * chosen/changed are left out: the event inbox already has a line for each.
 */
export const LIFECYCLE_ACTIVITY_KINDS = [
  'moved_back',
  'stage_set',
  'released',
  'not_pursuing',
  'reopened',
  'archived',
  'unarchived',
  'details_edited',
  'leader_removed',
  'handed_over',
] as const satisfies readonly OpportunityEventKind[];
export type LifecycleActivityKind = (typeof LIFECYCLE_ACTIVITY_KINDS)[number];

/** The kinds the activity log shows beside the inbox's. */
export type ActivityKind = HubEventKind | LifecycleActivityKind | 'prd_version';

const STAGE_LABEL: Record<string, string> = {
  to_build: 'Opportunity',
  accepted: 'Accepted for building',
  building: 'Building',
  released: 'Released',
};

const FIELD_LABEL: Record<string, string> = {
  title: 'title',
  plannedMonth: 'month',
  size: 'size',
  goal: 'goal',
};

/** "a", "a and b", "a, b and c". */
function listed(words: string[]): string {
  if (words.length <= 1) return words.join('');
  return `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}`;
}

/** One plain line for a lifecycle event or a PRD version (never the free text a person wrote). */
export function lifecycleLine(
  kind: LifecycleActivityKind | 'prd_version',
  payload: Record<string, unknown>,
): string {
  switch (kind) {
    case 'details_edited': {
      const fields = (Array.isArray(payload.fields) ? payload.fields : [])
        .map((f) => FIELD_LABEL[str(f)])
        .filter(Boolean);
      if (fields.length === 1 && fields[0] === 'title') return 'Title changed';
      return fields.length
        ? `Details edited: ${listed(fields)}`
        : 'Details edited';
    }
    case 'stage_set':
      return `Stage set to ${STAGE_LABEL[str(payload.to)] ?? 'a new stage'}`;
    case 'released':
      return 'Marked released';
    case 'not_pursuing':
      return 'Marked Not pursuing';
    case 'reopened':
      return 'Reopened';
    case 'archived':
      return 'Archived';
    case 'unarchived':
      return 'Un-archived';
    case 'leader_removed':
      return 'Leader removed';
    case 'handed_over':
      return payload.toName
        ? `Handed over to ${str(payload.toName)}`
        : 'Handed over to a new leader';
    case 'moved_back':
      return 'Moved back: a section was reopened';
    case 'prd_version': {
      const n =
        typeof payload.version === 'number' ? ` ${payload.version}` : '';
      return payload.author === 'person'
        ? `PRD version${n} saved after an edit`
        : `PRD version${n} written${payload.label ? ` (${str(payload.label)})` : ''}`;
    }
    default:
      return 'Something happened';
  }
}

export function isLifecycleKind(
  kind: ActivityKind,
): kind is LifecycleActivityKind | 'prd_version' {
  return (
    kind === 'prd_version' ||
    (LIFECYCLE_ACTIVITY_KINDS as readonly string[]).includes(kind)
  );
}

/** Both sources, newest first, cut to `limit`. */
export function mergeActivity<T extends { createdAt: Date | string }>(
  a: T[],
  b: T[],
  limit: number,
): T[] {
  return [...a, ...b]
    .sort(
      (x, y) =>
        new Date(y.createdAt).getTime() - new Date(x.createdAt).getTime(),
    )
    .slice(0, limit);
}
