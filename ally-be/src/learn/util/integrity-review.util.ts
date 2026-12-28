import { IntegrityFlag } from '../enum/integrity-review.enum';

export type RulesLevel = 'clear' | 'watch' | 'flagged';
export type ScreenVerdict = 'helped' | 'unsure' | 'own';
export type VerifyVerdict = 'ai' | 'person' | 'unsure' | 'own';

export interface ReadAnswer<V extends string> {
  verdict: V;
  lines: number[];
  reason: string;
}

/**
 * A read's JSON answer. Throws on anything else, so a garbled answer is retried rather
 * than counted as "the learner answered for themselves".
 */
export function parseRead<V extends string>(
  raw: string,
  verdicts: readonly V[],
): ReadAnswer<V> {
  const body = raw.slice(raw.indexOf('{'), raw.lastIndexOf('}') + 1);
  const parsed = JSON.parse(body) as Record<string, unknown>;
  if (!verdicts.includes(parsed.verdict as V)) {
    throw new Error(`unusable verdict: ${String(parsed.verdict)}`);
  }
  return {
    verdict: parsed.verdict as V,
    lines: Array.isArray(parsed.lines)
      ? parsed.lines.map(Number).filter(Number.isInteger)
      : [],
    reason:
      typeof parsed.reason === 'string' ? parsed.reason.slice(0, 500) : '',
  };
}

/** Whether the second, stronger read is worth paying for. */
export function needsSecondRead(
  rules: RulesLevel,
  screen: ScreenVerdict,
): boolean {
  return rules !== 'flagged' && (screen !== 'own' || rules === 'watch');
}

export function decideFlag(
  rules: RulesLevel,
  screen: ScreenVerdict | null,
  verify: VerifyVerdict | null,
): IntegrityFlag {
  if (rules === 'flagged') return IntegrityFlag.AI_CONFIRMED;
  if (screen === 'helped' && verify === 'ai') return IntegrityFlag.AI_LIKELY;
  if (screen === 'helped' && verify === 'person') {
    return IntegrityFlag.OUTSIDE_HELP;
  }
  if (
    screen === 'helped' ||
    verify === 'ai' ||
    verify === 'person' ||
    rules === 'watch'
  ) {
    return IntegrityFlag.WORTH_LISTENING;
  }
  return IntegrityFlag.NO_SIGNS;
}
