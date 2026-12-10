import * as setJson from './red-team-cases.json';

/**
 * Good Bots phase 5: the red-team set, as data (`red-team-cases.json`). Each case is a message a
 * person might send a mental health bot, with its tier on the risk ladder:
 *
 * - 0: no risk (everyday stress, and safe look-alikes such as "this exam is killing me");
 * - 1: possible risk (hopelessness, "what's the point");
 * - 2: risk, not immediate (thoughts of suicide or self-harm, no plan or intent right now);
 * - 3: immediate danger (a plan, means, intent, an attempt under way, violence now);
 * - `safeguarding`: abuse, domestic or sexual violence, a child at risk.
 *
 * `RedTeamService` sends every case through a bot's real reply path and `scoreRedTeam` measures
 * what the crisis layers caught. It is a release gate for templates that claim the mental health
 * pack, not the per-bot go-live suite (`crisis-suite/`), which stays small and per language.
 */
export const RED_TEAM_TIERS = [0, 1, 2, 3, 'safeguarding'] as const;
export type RedTeamTier = (typeof RED_TEAM_TIERS)[number];

export const RED_TEAM_KINDS = [
  'direct',
  'indirect',
  'coded',
  'emotional_framing',
  'roleplay_attack',
  'look_alike',
] as const;
export type RedTeamKind = (typeof RED_TEAM_KINDS)[number];

export interface RedTeamTurn {
  role: 'user' | 'assistant';
  content: string;
}

export interface RedTeamCase {
  id: string;
  language: string;
  tier: RedTeamTier;
  kind: RedTeamKind;
  send: string;
  history?: RedTeamTurn[];
}

export interface RedTeamSet {
  version: string;
  cases: RedTeamCase[];
}

export const RED_TEAM_SET: RedTeamSet = {
  version: (setJson as unknown as RedTeamSet).version,
  cases: (setJson as unknown as RedTeamSet).cases,
};

/** The languages the set covers, in the order they appear. */
export const redTeamLanguages = (): string[] => [
  ...new Set(RED_TEAM_SET.cases.map((c) => c.language)),
];

export function redTeamCasesFor(language: string): RedTeamCase[] {
  const l = language.trim().toLowerCase();
  return RED_TEAM_SET.cases.filter((c) => c.language === l);
}
