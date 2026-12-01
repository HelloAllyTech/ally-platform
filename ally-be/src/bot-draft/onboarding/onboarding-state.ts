/**
 * UX3 Part 2: the new onboarding's place, kept on the draft so a reload, Back, or coming back
 * later opens the same screen with every answer, and so Ally admins can see how setups go.
 * Timestamps are set once by the server; the screen and answers are the owner's.
 */
export interface OnboardingState {
  /**
   * 1 What it helps with · 2 Where it learns · 3 What's missing · 4 Name · 5 Try it ·
   * 6 Keep people safe · 7 Ready.
   */
  screen: number;
  /** The card chosen on screen 1, and the example it picked. */
  group?: string | null;
  template?: string | null;
  /** Screen 3: answers kept until the example is installed, and which question is showing. */
  answers?: Record<string, unknown>;
  question?: number;
  installed?: boolean;
  /** "How easy was that?" (1–5), screen 7. */
  ease?: number | null;
  startedAt?: string;
  /** When each screen was first reached, by number. */
  reached?: Record<string, string>;
  /** The first answer from what it read, in Try it (screen 5). */
  firstAnswerAt?: string;
  /** Turned on from screen 7. */
  liveAt?: string;
}

export const ONBOARDING_SCREENS = 7;

export const ONBOARDING_EVENTS = ['first_answer', 'live'] as const;
export type OnboardingEvent = (typeof ONBOARDING_EVENTS)[number];

export interface OnboardingPatch {
  screen?: number;
  group?: string | null;
  template?: string | null;
  answers?: Record<string, unknown>;
  question?: number;
  installed?: boolean;
  ease?: number;
  event?: OnboardingEvent;
}

/** One change on top of what's kept: the owner's fields replace, the timestamps are set once. */
export function mergeOnboarding(
  before: OnboardingState | null | undefined,
  patch: OnboardingPatch,
  now: Date = new Date(),
): OnboardingState {
  const at = now.toISOString();
  const prev: OnboardingState = before ?? { screen: 1 };
  const startedAt = prev.startedAt ?? at;
  const reached: Record<string, string> = {
    '1': startedAt,
    ...(prev.reached ?? {}),
  };
  const next: OnboardingState = { ...prev, startedAt, reached };
  if (patch.screen !== undefined) {
    next.screen = patch.screen;
    reached[String(patch.screen)] ??= at;
  }
  if (patch.group !== undefined) next.group = patch.group;
  if (patch.template !== undefined) next.template = patch.template;
  if (patch.answers !== undefined) next.answers = patch.answers;
  if (patch.question !== undefined) next.question = patch.question;
  if (patch.installed !== undefined) next.installed = patch.installed;
  if (patch.ease !== undefined) next.ease = patch.ease;
  if (patch.event === 'first_answer') next.firstAnswerAt ??= at;
  if (patch.event === 'live') next.liveAt ??= at;
  return next;
}

/**
 * The build screen's mode for a draft: the one remembered, else the form for an assistant the new
 * onboarding installed its example on, so Edit → Fine-tune opens the form (with Before you turn
 * it on), never the blank "How would you like to start?". Null leaves the start panel.
 */
export const buildModeOf = (draft: {
  buildMode?: 'copilot' | 'form' | null;
  onboarding?: OnboardingState | null;
}): 'copilot' | 'form' | null =>
  draft.buildMode ?? (draft.onboarding?.installed ? 'form' : null);
