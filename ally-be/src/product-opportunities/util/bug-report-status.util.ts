/**
 * What a bug reporter sees about their report (roadmap flow fixes, US-12): one plain status in the
 * reporter's own words, worked out from the report's idea row and, once it is queued, Bug Hunter's
 * own status. Pure. Bug Hunter's internal states (queued, running, failed, needs_you) are never
 * shown as such: a failed fix attempt is "with the team", not an error the reporter must read.
 *
 * A bug is its own track, not an idea going through Rough idea → Released: it enters Bug Hunter's
 * queue and is judged and fixed there. See `ally-be/docs/roadmap-bug-reports.md`.
 */
export type BugReportStatusKey =
  | 'received'
  | 'investigating'
  | 'with_team'
  | 'fix_in_review'
  | 'fixed'
  | 'released'
  | 'closed';

export interface BugReportStatus {
  key: BugReportStatusKey;
  label: string;
  /** One sentence on what happens next. */
  detail: string;
}

export interface BugReportStatusInput {
  /** The report reached Bug Hunter's queue (`roadmap_opportunities.bugHunterQueuedAt` is set). */
  queued: boolean;
  /** `bughunter.bugs.status`, or null when there is no queue row (yet). */
  status: string | null;
  /** `bughunter.bugs.dismissed_reason` when the bug was closed without a fix. */
  dismissedReason?: string | null;
}

const CLOSED_WHY: Record<string, string> = {
  not_a_bug: 'Closed: not a bug',
  duplicate: 'Closed: already reported',
  wont_fix: "Closed: won't be fixed",
};

export function bugReportStatus(input: BugReportStatusInput): BugReportStatus {
  const status = input.queued ? input.status : null;
  switch (status) {
    case 'queued':
    case 'running':
      return {
        key: 'investigating',
        label: 'Being investigated',
        detail: 'Bug Hunter is looking into it now.',
      };
    case 'needs_you':
    case 'failed':
      return {
        key: 'with_team',
        label: 'With the team',
        detail: 'A person is looking at it.',
      };
    case 'pr_open':
      return {
        key: 'fix_in_review',
        label: 'Fix in review',
        detail: 'A fix has been written and is being reviewed.',
      };
    case 'merged':
      return {
        key: 'fixed',
        label: 'Fixed',
        detail: 'The fix is ready and will go live in the next release.',
      };
    case 'released':
      return {
        key: 'released',
        label: 'Fixed and live',
        detail: 'The fix is live.',
      };
    case 'done':
      return {
        key: 'closed',
        label: CLOSED_WHY[input.dismissedReason ?? ''] ?? 'Closed',
        detail: 'The team has finished with this report.',
      };
    case 'backlog':
      return {
        key: 'received',
        label: 'Received',
        detail: 'Bug Hunter has it. The team will look at it.',
      };
    default:
      return {
        key: 'received',
        label: 'Received',
        detail: 'We have your report and it is on its way to Bug Hunter.',
      };
  }
}
