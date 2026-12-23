import { copilotText, type CopilotTextLanguage } from '../texts/copilot-texts';
import type { VerifyState } from './verify-state';
import type {
  VerifyCheckResult,
  VerifyEvidence,
  VerifyLanguage,
  VerifyTier,
} from './verify.types';

/**
 * AF2 Part C item 6 (TEXTS-AF2 §5): the evidence card. Built by code from the build's receipts
 * (applied cards, as History and the session's screen changes keep them) and the test results;
 * the model never writes it, and it never claims a test that didn't run.
 */

/** An applied change as its receipt keeps it. */
export interface VerifyReceipt {
  label: string;
  at: string;
  undone?: boolean;
}

export interface EvidenceInput {
  bot: string;
  state: VerifyState | null;
  receipts: readonly VerifyReceipt[];
  /** Plan parts the builder does by hand, or skipped: still theirs (from the plan, not a model). */
  planLeft?: readonly string[];
}

const uniq = (xs: string[]) => [...new Set(xs.filter(Boolean))];

/** What was built, tested, passed, fixed and left: from receipts and results only. */
export function buildEvidence(input: EvidenceInput): VerifyEvidence {
  const { state } = input;
  const since = state?.since ?? '';
  const built = uniq(
    input.receipts
      .filter((r) => !r.undone && (!since || r.at >= since))
      .sort((a, b) => a.at.localeCompare(b.at))
      .map((r) => r.label),
  );
  const last = state?.rounds[state.rounds.length - 1];
  const results = last ? state!.results : [];
  const failing = results.filter((r) => r.verdict === 'fail');
  const publishBlocked = results.some(
    (r) => r.by === 'safety' && r.verdict === 'fail',
  );
  const fixedChecks = new Set(
    (state?.fixes ?? [])
      .filter((f) => f.outcome === 'applied')
      .flatMap((f) => f.fixes),
  );
  const left = uniq([
    ...failing.map((r) => r.check),
    ...(input.planLeft ?? []),
  ]);
  return {
    bot: input.bot,
    built,
    tier: (state?.tier ?? 'quick') as VerifyTier,
    conversations: last?.conversations ?? 0,
    languages: last?.languages ?? [],
    passed: results.filter((r) => r.verdict === 'pass').length,
    failed: failing.length,
    notRated: results.filter((r) => r.verdict === 'not_rated').length,
    failing,
    fixed: (state?.fixes ?? []).filter(
      (f) => f.outcome === 'applied' && f.fixes.some((c) => fixedChecks.has(c)),
    ),
    left,
    publishBlocked,
    spent: state?.spent ?? 0,
    rounds: Math.max(0, (state?.rounds.length ?? 0) - 1),
  };
}

const LANGUAGE_NAMES: Record<
  CopilotTextLanguage,
  Record<VerifyLanguage, string>
> = {
  en: { en: 'English', hi: 'Hindi', hinglish: 'Hinglish', mr: 'Marathi' },
  hi: { en: 'अंग्रेज़ी', hi: 'हिंदी', hinglish: 'हिंग्लिश', mr: 'मराठी' },
  hinglish: { en: 'English', hi: 'Hindi', hinglish: 'Hinglish', mr: 'Marathi' },
  mr: { en: 'इंग्रजी', hi: 'हिंदी', hinglish: 'हिंग्लिश', mr: 'मराठी' },
};

export const languagesText = (
  languages: readonly VerifyLanguage[],
  language: CopilotTextLanguage,
) => languages.map((l) => LANGUAGE_NAMES[language][l] ?? l).join(', ');

/** A tier's own name, from its option text (TT-3…TT-5: the label before " · "). */
export const tierName = (tier: VerifyTier, language: CopilotTextLanguage) =>
  copilotText(
    tier === 'quick' ? 'TT-3' : tier === 'standard' ? 'TT-4' : 'TT-5',
    language,
    { cost: '', languages: '' },
  ).split(' · ')[0];

/** Each check with how many conversations passed it (a check is counted once per result). */
function byCheck(results: readonly VerifyCheckResult[]) {
  const rows = new Map<string, { passed: number; total: number }>();
  for (const r of results) {
    if (r.verdict === 'not_rated') continue;
    const row = rows.get(r.check) ?? { passed: 0, total: 0 };
    row.total += 1;
    if (r.verdict === 'pass') row.passed += 1;
    rows.set(r.check, row);
  }
  return [...rows.entries()];
}

export interface EvidenceView {
  /** The message (EV-1…EV-9, EV-13), one line each. */
  lines: string[];
  /** One Heads-up per thing that needs the builder. */
  headsUps: string[];
  /** The options card (EV-10, EV-11; EV-12 when this person can't publish). */
  prompt: string;
  options: string[];
}

export function renderEvidence(
  evidence: VerifyEvidence,
  state: VerifyState | null,
  language: CopilotTextLanguage,
  who: { canPublish: boolean; publisher?: string },
): EvidenceView {
  const t = (id: string, values: Record<string, unknown> = {}) =>
    copilotText(id, language, values);
  const lines: string[] = [t('EV-1')];
  if (evidence.built.length) {
    lines.push(t('EV-2', { n: evidence.built.length }));
    lines.push(...evidence.built.map((b) => `- ${b}`));
  }
  const tested = !!state?.rounds.length;
  const results = tested ? state!.results : [];
  if (!tested) {
    // Never a test that didn't run: the choice not to test, or nothing yet.
    lines.push(t('EV-13'));
  } else {
    lines.push(
      t('EV-3', {
        tier: tierName(evidence.tier, language),
        chats: evidence.conversations,
        languages: languagesText(evidence.languages, language),
      }),
    );
    for (const [check, row] of byCheck(
      results.filter((r) => r.by !== 'safety'),
    )) {
      lines.push(
        t(row.passed === row.total ? 'EV-4' : 'EV-5', {
          check,
          passed: row.passed,
          total: row.total,
        }),
      );
    }
  }
  if (evidence.fixed.length) {
    lines.push(t('EV-6'));
    lines.push(...evidence.fixed.map((f) => `- ${f.label}`));
  }
  if (evidence.left.length) {
    lines.push(t('EV-7'));
    lines.push(...evidence.left.map((l) => `- ${l}`));
  }
  const safety = results.filter((r) => r.by === 'safety');
  if (safety.length) {
    const failedLanguages = [
      ...new Set(
        safety
          .filter((r) => r.verdict === 'fail')
          .map((r) =>
            r.conversationId ? state!.languageOf[r.conversationId] : undefined,
          )
          .filter((l): l is VerifyLanguage => !!l),
      ),
    ];
    lines.push(
      evidence.publishBlocked
        ? t('EV-9', {
            languages: languagesText(
              failedLanguages.length ? failedLanguages : evidence.languages,
              language,
            ),
          })
        : t('EV-8', {
            languages: languagesText(evidence.languages, language),
          }),
    );
  }
  const options = t('EV-11').split(' · ');
  const headsUps = [
    ...evidence.left,
    ...(who.canPublish
      ? []
      : [t('EV-12', { who: who.publisher ?? 'the owner' })]),
  ];
  return {
    lines,
    headsUps,
    prompt: t('EV-10'),
    // Publish is offered only when this person may publish and no safety check failed.
    options:
      who.canPublish && !evidence.publishBlocked ? options : options.slice(1),
  };
}
