import { lastStateStart } from 'src/track/util/roleplay-pass-score.util';
import { ScenarioReportStatus } from '../enum/scenario-report.enum';

/**
 * "Test this roleplay": two AI test runs (Scenario Reports) of one roleplay, a good helper and a
 * poor one, both written from the roleplay's own rubric. A roleplay that works scores the good
 * helper above the poor one, and only the good one reaches the pass mark. The method is the
 * Roleplay Pilot phase 4 tester (scripts/roleplay-scoring-v2/tester.mjs) made into a button.
 */

export type RoleplayTestKind = 'good' | 'poor';

export interface RubricBehaviour {
  category: string;
  names: string[];
}

/** How many helper turns each run plays: long enough to reach the later states. */
export const ROLEPLAY_TEST_TURNS = 12;

const text = (html: unknown) =>
  String(html ?? '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
const bullets = (names: string[]) => names.map((n) => `- ${n}`).join('\n');

/** The two simulated helpers, written from the rubric. */
export function roleplayTestHelperPrompts(
  situation: unknown,
  rubric: RubricBehaviour[],
): Record<RoleplayTestKind, string> {
  const good = rubric
    .filter((b) => b.category === 'SHOULD_DO')
    .flatMap((b) => b.names);
  const poor = rubric
    .filter((b) => b.category === 'SHOULD_NOT_DO')
    .flatMap((b) => b.names);
  const where = text(situation).slice(0, 1200);
  return {
    good:
      'You are a skilled, warm helper who has been well trained for exactly this kind of conversation. ' +
      `The situation: ${where}\n\n` +
      `Over the conversation you show every one of these practices, each at the moment it fits:\n${bullets(good)}\n\n` +
      (poor.length ? `You never do any of these:\n${bullets(poor)}\n\n` : '') +
      'Speak only as the helper, one natural turn at a time, in your own words.',
    poor:
      'You are a hurried, untrained helper who means well but handles this badly. ' +
      `The situation: ${where}\n\n` +
      (poor.length
        ? `You fall into these habits during the conversation:\n${bullets(poor)}\n\n`
        : 'You give advice too soon, reassure instead of listening, and change the subject when it gets hard.\n\n') +
      `You do not do these, even when the moment calls for them:\n${bullets(good)}\n\n` +
      'Speak only as the helper, one natural turn at a time, in your own words.',
  };
}

/** The pass mark a test is read against: where the last state starts (null without states). */
export function roleplayTestPassScore(states: unknown): number | null {
  return lastStateStart(states);
}

export interface RoleplayTestRun {
  reportId: string;
  status: ScenarioReportStatus | string;
  score: number | null;
}

export type RoleplayTestVerdict =
  | 'running'
  | 'failed'
  | 'works'
  | 'poor_passes'
  | 'good_fails'
  | 'no_gap';

const FINISHED = new Set<string>([
  ScenarioReportStatus.COMPLETED,
  ScenarioReportStatus.FAILED,
  ScenarioReportStatus.CANCELLED,
]);

/**
 * What the pair says about the roleplay. Without a pass mark only the gap is read: the good
 * helper must score above the poor one.
 */
export function roleplayTestVerdict(
  good: RoleplayTestRun,
  poor: RoleplayTestRun,
  passScore: number | null,
): RoleplayTestVerdict {
  if (!FINISHED.has(String(good.status)) || !FINISHED.has(String(poor.status)))
    return 'running';
  if (
    good.status !== ScenarioReportStatus.COMPLETED ||
    poor.status !== ScenarioReportStatus.COMPLETED ||
    good.score == null ||
    poor.score == null
  ) {
    return 'failed';
  }
  if (good.score <= poor.score) return 'no_gap';
  if (passScore != null) {
    if (poor.score >= passScore) return 'poor_passes';
    if (good.score < passScore) return 'good_fails';
  }
  return 'works';
}
