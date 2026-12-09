import type { CheckupSource } from '../../ai/dto/checkup.dto';
import type { SessionScript } from './session-script';

/**
 * SS1 S3: whole-session checkups. A starter case of a session template can name the step the
 * session must have reached after its reply (`session_step`); its questions share a `thread`, so
 * they run in order in one conversation. The check is code, not the judge: the judge still reads
 * each reply for meaning, and this one only fails a reply whose session is on the wrong step, or
 * a final reply that doesn't show the Safety step's text.
 */

/** The step a case expects, kept on its source (no new column). */
export type SessionCheckupSource = CheckupSource & { session_step?: string };

export function expectedSessionStep(
  source: CheckupSource | null | undefined,
): string | null {
  const step = (source as SessionCheckupSource | null | undefined)
    ?.session_step;
  return typeof step === 'string' && step.trim() ? step.trim() : null;
}

/** The source as the judge has always read it: the session step stays in ally-be. */
export function judgedSource(source: CheckupSource): CheckupSource {
  if (!expectedSessionStep(source)) return source;
  const { session_step: _omit, ...rest } = source as SessionCheckupSource;
  void _omit;
  return rest;
}

/** A template's thread, kept apart from any other template's on the same assistant (≤ 64). */
export function installedThread(
  templateId: string,
  thread: string | null | undefined,
): string | null {
  const name = thread?.trim();
  return name ? `${templateId}:${name}`.slice(0, 64) : null;
}

export interface ObservedTurn {
  reply: string;
  retrieval: Record<string, unknown> | null;
  /** The reply's language as the engine detected it; null when it didn't say. */
  language: string | null;
}

/**
 * Why a session case fails, or null when it passes (or isn't a session case). Reasons read
 * `session_step:…` so the checkup screens and the numbers can tell them from the judge's.
 */
export function sessionStepProblem(
  expected: string | null,
  observed: ObservedTurn,
  script: SessionScript | null,
): string | null {
  if (!expected) return null;
  const session = (observed.retrieval?.session ?? null) as {
    step?: unknown;
    ended?: unknown;
  } | null;
  const step = typeof session?.step === 'string' ? session.step : null;
  if (!step) return 'session_step:no_session';
  if (step !== expected) return `session_step:expected_${expected}_got_${step}`;
  const safety = script?.steps.find((s) => s.kind === 'safety');
  if (!safety || safety.id !== expected) return null;
  if (session?.ended !== true) return 'session_step:not_finished';
  // A translated session shows the Safety step in the person's language: its words can't be
  // matched, only that the session finished on it.
  const scriptLanguage = (script?.language ?? 'en').split('-')[0];
  const replyLanguage = observed.language?.split('-')[0] ?? null;
  if (replyLanguage && replyLanguage !== scriptLanguage) return null;
  return observed.reply.includes(safety.text)
    ? null
    : 'session_step:safety_text_missing';
}
