import { fenceScrub } from 'src/strategy-agent/util/strategy-fence.util';
import {
  DECISION_CARD_LIMITS,
  type NewDecisionCard,
} from '../decision-cards/decision-cards.rules';
import { hubPaths } from '../front-door/front-door.rules';
import { hubDayLabel } from '../hub-day';
import type { HubBuildPr } from '../opportunities/opportunity-builder.port';

/**
 * "Is it live?" (12-30, owner): a PRD's result is counted from its release day, and only its
 * builder's word sets that. So its builder is asked once its code has merged and it has not moved.
 */
export const RELEASE_SOURCE = 'hub_release';

export const RELEASE_ASK = {
  /** No more of its code merged for this long: earlier is likely the middle of the work. */
  QUIET_DAYS: 3,
  /** "Merged, not live yet" is asked again after this long. */
  AGAIN_DAYS: 7,
  /** How far back merged pull requests are looked for. */
  LOOK_BACK_DAYS: 30,
  /** GitHub is asked this often at most. */
  EVERY_MS: 60 * 60_000,
  /** Pull requests a card links to, newest first. */
  LINKS_MAX: 3,
} as const;

const DAY_MS = 86_400_000;

export interface MergedPull {
  number: number;
  title: string;
  url: string;
  mergedAt: Date;
}

export interface ReleaseAskFacts {
  id: string;
  code: string;
  title: string;
  leaderUserId: number;
  /** When someone last moved its stage: what merged before that, they knew of. */
  stageSetAt: Date | null;
  builderSessionId: string | null;
  /** How many times it was asked. */
  asked: number;
  /** The newest card, whoever it went to. */
  lastStatus: 'open' | 'answered' | 'withdrawn' | null;
  lastAnswer: string | null;
  lastAnsweredAt: Date | null;
}

export const releaseRef = (id: string, n: number) => `${id}:${n}`;
export const releaseOfRef = (ref: string) => ref.split(':')[0];

/** Pull requests by the PRD code in their title: "OPP-0142" and never "OPP-01421". */
export function byCode(
  pulls: readonly MergedPull[],
): Map<string, MergedPull[]> {
  const out = new Map<string, MergedPull[]>();
  for (const p of pulls)
    for (const code of new Set(
      (p.title.match(/\bOPP-\d+\b/gi) ?? []).map((c) => c.toUpperCase()),
    ))
      out.set(code, [...(out.get(code) ?? []), p]);
  return out;
}

/** What Builder merged; null while one of its pull requests is still open: nobody is asked yet. */
export const builtByBuilder = (
  prs: readonly HubBuildPr[],
): MergedPull[] | null =>
  prs.some((p) => !p.merged && p.state !== 'closed')
    ? null
    : prs.flatMap((p) =>
        p.mergedAt
          ? [
              {
                number: p.number,
                title: `${p.repo} #${p.number}`,
                url: p.url,
                mergedAt: new Date(p.mergedAt),
              },
            ]
          : [],
      );

/** Whether its builder is asked now. */
export function askNow(
  f: ReleaseAskFacts,
  pulls: readonly MergedPull[],
  now: Date,
): boolean {
  if (f.lastStatus === 'open') return false;
  const answeredAt = f.lastAnsweredAt ? +new Date(f.lastAnsweredAt) : 0;
  const movedAt = f.stageSetAt ? +new Date(f.stageSetAt) : 0;
  if (
    f.lastAnswer === 'not_live' &&
    movedAt < answeredAt &&
    +now - answeredAt >= RELEASE_ASK.AGAIN_DAYS * DAY_MS
  )
    return true;
  const newest = Math.max(0, ...pulls.map((p) => +p.mergedAt));
  return (
    newest > Math.max(answeredAt, movedAt) &&
    +now - newest >= RELEASE_ASK.QUIET_DAYS * DAY_MS
  );
}

const clip = (s: string, n: number) =>
  s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s;

export function releaseCard(
  f: ReleaseAskFacts,
  pulls: readonly MergedPull[],
): NewDecisionCard {
  const L = DECISION_CARD_LIMITS;
  const ask = 'Is it live? ';
  const newest = [...pulls].sort((a, b) => +b.mergedAt - +a.mergedAt);
  return {
    source: RELEASE_SOURCE,
    externalRef: releaseRef(f.id, f.asked + 1),
    recipientUserId: f.leaderUserId,
    title: `${ask}${clip(f.title, L.title.max - ask.length)}`,
    context: [
      newest.length
        ? `Its code last merged on ${hubDayLabel(newest[0].mergedAt)}.`
        : 'Its code has merged.',
      'Its result is counted from the day you say it is live.',
    ].join('\n'),
    format: 'pick_one',
    options: [
      {
        key: 'live',
        label: "Yes, it's live",
        consequence: 'It is marked released today.',
      },
      {
        key: 'not_live',
        label: 'Merged, not live yet',
        consequence: 'You are asked again in a week.',
      },
      {
        key: 'more',
        label: 'More to build',
        consequence: 'You are asked again after more of it merges.',
      },
    ],
    sources: [
      { label: f.code, url: hubPaths.opportunity(f.code) },
      ...newest
        .filter((p) => /^https:\/\/\S+$/.test(p.url))
        .slice(0, RELEASE_ASK.LINKS_MAX)
        .map((p) => ({
          label:
            clip(fenceScrub(p.title).trim(), L.sourceLabel.max) ||
            `#${p.number}`,
          url: p.url,
        })),
    ],
    priority: 'normal',
  };
}
