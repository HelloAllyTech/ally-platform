import { Inject, Injectable, Optional } from '@nestjs/common';
import type { CopilotRunClaims } from '../gateway/copilot-run-token.service';
import type { CopilotCoreDeps } from '../gateway/copilot-deps';
import { screenChangesOf } from '../gateway/screen-tools/screen-cards';
import { partLine, type BotPlan } from '../gateway/screen-tools/plan-tools';
import { copilotText, type CopilotTextLanguage } from '../texts/copilot-texts';
import {
  buildEvidence,
  renderEvidence,
  tierName,
  type VerifyReceipt,
} from './verify-evidence';
import {
  FALLBACK_TIERS,
  VERIFY_ASK_FIRST,
  VERIFY_CAP,
  VERIFY_JUDGE,
  VERIFY_MAX_ROUNDS,
  VERIFY_SAFETY,
  VERIFY_SIMULATOR,
  VERIFY_TIERS,
  type VerifyCapPort,
  type VerifyJudgePort,
  type VerifySafetyPort,
  type VerifySimulatorPort,
  type VerifyTiersPort,
} from './verify-loop.ports';
import {
  nextStep,
  VERIFY_STATE_KEY,
  verifyStateOf,
  type VerifyRoundRecord,
  type VerifyState,
} from './verify-state';
import type {
  VerifyCheckResult,
  VerifyFix,
  VerifyLanguage,
  VerifyTier,
} from './verify.types';

const TIERS: readonly VerifyTier[] = ['quick', 'standard', 'full'];
const TEXT_LANGUAGES: readonly CopilotTextLanguage[] = [
  'en',
  'hi',
  'hinglish',
  'mr',
];

/** The bot's `languages` field ("hi-Latn" is Hinglish) as the verify loop's languages. */
export function botLanguages(value: unknown): VerifyLanguage[] {
  const codes = Array.isArray(value) ? value.map((v) => String(v)) : [];
  const out = codes
    .map((c) =>
      c === 'hi-Latn' || c === 'hinglish'
        ? 'hinglish'
        : (['en', 'hi', 'mr'] as const).find((l) => c.toLowerCase() === l),
    )
    .filter((l): l is VerifyLanguage => !!l);
  return out.length ? [...new Set(out)] : ['en'];
}

const money = (n: number) => `$${n.toFixed(2)}`;

/**
 * AF2 Part C items 5–6 (chunk-af2 §3 AF2-V): plan → build → test → fix → evidence. The loop runs
 * a tier on the working copy, keeps each round on the Copilot session, and says what comes next:
 * a fix round (each fix is a change card the planner proposes and the builder confirms; this
 * service never writes the bot), or the evidence card. At most three fix rounds; a round that
 * improves nothing stops the fixing. Ally pays for tests, under a daily limit per builder.
 */
@Injectable()
export class VerifyLoopService {
  constructor(
    @Optional()
    @Inject(VERIFY_SIMULATOR)
    private readonly simulator?: VerifySimulatorPort,
    @Optional() @Inject(VERIFY_JUDGE) private readonly judge?: VerifyJudgePort,
    @Optional()
    @Inject(VERIFY_SAFETY)
    private readonly safety?: VerifySafetyPort,
    @Optional() @Inject(VERIFY_TIERS) private readonly tiers?: VerifyTiersPort,
    @Optional() @Inject(VERIFY_CAP) private readonly cap?: VerifyCapPort,
  ) {}

  private languageOf(args: Record<string, any>): CopilotTextLanguage {
    const l = String(args.language ?? 'en') as CopilotTextLanguage;
    return TEXT_LANGUAGES.includes(l) ? l : 'en';
  }

  private specOf(tier: VerifyTier, languages: VerifyLanguage[]) {
    return this.tiers?.spec(tier, languages) ?? FALLBACK_TIERS[tier];
  }

  private async languagesOf(deps: CopilotCoreDeps, claims: CopilotRunClaims) {
    try {
      const read = await deps.registry.read(claims.chatbotId, 'languages');
      return botLanguages(read.value);
    } catch {
      return ['en'] as VerifyLanguage[];
    }
  }

  private async session(deps: CopilotCoreDeps, claims: CopilotRunClaims) {
    const session = await deps.sessions.ensure(claims.chatbotId, claims.userId);
    return {
      id: session.id,
      state: verifyStateOf(session.metadata),
      plan: (session.metadata?.botPlan as BotPlan | undefined) ?? null,
      metadata: session.metadata ?? {},
    };
  }

  private async keep(
    deps: CopilotCoreDeps,
    sessionId: string,
    state: VerifyState,
  ) {
    await deps.sessions.patchMetadata?.(sessionId, {
      [VERIFY_STATE_KEY]: state,
    });
  }

  /** Applied changes, newest last: History's rows and the session's screen changes. */
  private async receipts(
    deps: CopilotCoreDeps,
    claims: CopilotRunClaims,
    metadata: Record<string, any>,
  ): Promise<VerifyReceipt[]> {
    const screen = screenChangesOf(metadata).map((r) => ({
      label: r.label,
      at: r.at,
      undone: r.undone,
    }));
    let history: VerifyReceipt[] = [];
    try {
      const rows = (await deps.changes.history(
        claims.chatbotId,
        { limit: 90 },
        claims.userId,
      )) as unknown as {
        label?: string | null;
        field?: string | null;
        at: string;
        undone?: boolean;
      }[];
      history = rows.map((r) => ({
        label: String(r.label ?? r.field ?? ''),
        at: String(r.at),
        undone: !!r.undone,
      }));
    } catch {
      // History not readable for this person: only the Copilot's own screen changes count.
    }
    return [...screen, ...history].filter((r) => r.label);
  }

  /** The tier choice (TT-2…TT-8): each tier's cost, and what today's limit allows. */
  async options(
    deps: CopilotCoreDeps,
    claims: CopilotRunClaims,
    args: Record<string, any>,
  ) {
    await deps.access.assertMember(claims.chatbotId, claims.userId);
    const language = this.languageOf(args);
    const languages = await this.languagesOf(deps, claims);
    const limit = (await this.cap?.left(claims.userId)) ?? null;
    const { plan } = await this.session(deps, claims);
    const t = (id: string, v: Record<string, unknown> = {}) =>
      copilotText(id, language, v);
    return {
      ok: true,
      prompt: t('TT-2', { bot: plan?.bot ?? '' }),
      options: TIERS.map((tier) => {
        const spec = this.specOf(tier, languages);
        const text = t(
          tier === 'quick' ? 'TT-3' : tier === 'standard' ? 'TT-4' : 'TT-5',
          {
            cost: money(spec.costCeiling),
            languages: languages.join(', '),
          },
        );
        const over = limit && spec.costCeiling > limit.left;
        return {
          tier,
          text,
          cost: spec.costCeiling,
          offered: !over,
          ...(over
            ? {
                why: t('TT-8', {
                  tier: text.split(' · ')[0],
                  cost: money(spec.costCeiling),
                  left: money(limit.left),
                }),
              }
            : {}),
        };
      }),
      no_test: t('TT-6'),
      ...(limit
        ? {
            limit: t('TT-7', {
              left: money(limit.left),
              cap: money(limit.cap),
            }),
          }
        : {}),
      writes_nothing: t('TT-10'),
    };
  }

  /**
   * test_bot: one test round at a tier. Refused over today's limit; over $0.25 it asks first
   * (`yes: true` once the builder said yes). After three fix rounds, or a round that improved
   * nothing, it stops and points to the evidence card.
   */
  async test(
    deps: CopilotCoreDeps,
    claims: CopilotRunClaims,
    args: Record<string, any>,
  ) {
    await deps.access.assertMember(claims.chatbotId, claims.userId);
    const language = this.languageOf(args);
    const t = (id: string, v: Record<string, unknown> = {}) =>
      copilotText(id, language, v);
    const session = await this.session(deps, claims);
    const op = String(args.op ?? 'test');

    if (op === 'options') return this.options(deps, claims, args);
    if (op === 'skip') {
      // The builder chose not to test: the evidence card says so (EV-13), never a result.
      const state: VerifyState = {
        ...(session.state ?? this.fresh(session.plan, 'quick')),
        skipped: true,
      };
      await this.keep(deps, session.id, state);
      return { ok: true, skipped: true, text: t('EV-13') };
    }

    if (!this.simulator || !this.judge)
      return {
        ok: false,
        refused: 'testing_off',
        reason: 'Testing is not on here yet.',
      };

    const tier = (TIERS as readonly string[]).includes(String(args.tier))
      ? (args.tier as VerifyTier)
      : (session.state?.tier ?? 'quick');
    const languages = await this.languagesOf(deps, claims);
    const spec = this.specOf(tier, languages);

    const prior = session.state;
    if (prior?.rounds.length) {
      const step = nextStep(prior.rounds, VERIFY_MAX_ROUNDS);
      if (step.kind === 'stop' && step.why !== 'all_passed' && !args.again)
        return {
          ok: false,
          stopped: step.why,
          text: t(step.why === 'three_rounds' ? 'FX-5' : 'FX-4'),
          next: 'read_evidence',
        };
    }

    const limit = await this.cap?.left(claims.userId);
    if (limit && spec.costCeiling > limit.left)
      return {
        ok: false,
        refused: 'daily_limit',
        text: t('TT-8', {
          tier: tierName(tier, language),
          cost: money(spec.costCeiling),
          left: money(limit.left),
        }),
      };
    if (spec.costCeiling > VERIFY_ASK_FIRST && args.yes !== true)
      return {
        ok: false,
        ask_first: true,
        tier,
        cost: spec.costCeiling,
        // The builder says yes, then test_bot again with "yes": true.
        text: t('TT-1', {
          tier: tierName(tier, language),
          what: `${spec.conversations} chats`,
          cost: money(spec.costCeiling),
        }),
      };

    const input = {
      chatbotId: claims.chatbotId,
      userId: claims.userId,
      tier: spec,
      languages: spec.everyLanguage ? languages : languages.slice(0, 1),
    };
    const sim = await this.simulator.run(input);
    const judged = await this.judge.judge({
      ...input,
      conversations: sim.conversations,
    });
    const safety = this.safety ? await this.safety.review(input) : null;
    const results: VerifyCheckResult[] = [
      ...judged.results,
      ...(safety?.results ?? []).map((r) => ({
        ...r,
        blocksPublish: r.verdict === 'fail',
      })),
    ];
    const conversations = [
      ...sim.conversations,
      ...(safety?.conversations ?? []),
    ];
    const spent = sim.spent + judged.spent + (safety?.spent ?? 0);
    await this.cap?.spend(claims.userId, spent);

    const base = prior ?? this.fresh(session.plan, tier);
    const failing = [
      ...new Set(
        results.filter((r) => r.verdict === 'fail').map((r) => r.check),
      ),
    ];
    const round: VerifyRoundRecord = {
      round: base.rounds.length + 1,
      tier,
      conversations: conversations.length,
      languages: input.languages,
      passed: results.filter((r) => r.verdict === 'pass').length,
      failed: results.filter((r) => r.verdict === 'fail').length,
      notRated: results.filter((r) => r.verdict === 'not_rated').length,
      failing,
      spent,
      at: new Date().toISOString(),
    };
    // The fixes of the round between the last test and this one: applied cards (receipts), and
    // the checks that failed then and pass now.
    const last = base.rounds[base.rounds.length - 1];
    const fixes: VerifyFix[] = [...base.fixes];
    if (last) {
      const now = await this.receipts(deps, claims, session.metadata);
      const applied = now.filter((r) => !r.undone && r.at > last.at);
      const nowFixed = last.failing.filter((c) => !failing.includes(c));
      applied.forEach((r, i) =>
        fixes.push({
          round: base.rounds.length,
          fixes: nowFixed,
          cardId: `${base.rounds.length}:${i + 1}`,
          label: r.label,
          outcome: 'applied',
        }),
      );
    }
    const rounds = [...base.rounds, round];
    const step = nextStep(rounds, VERIFY_MAX_ROUNDS);
    const state: VerifyState = {
      ...base,
      tier,
      rounds,
      results,
      languageOf: {
        ...base.languageOf,
        ...Object.fromEntries(conversations.map((c) => [c.id, c.language])),
      },
      fixes,
      stopped: step.kind === 'stop' ? step.why : null,
      spent: base.spent + spent,
      skipped: false,
    };
    await this.keep(deps, session.id, state);

    const failingRows = results
      .filter((r) => r.verdict === 'fail')
      .slice(0, 12)
      .map((r) => ({
        check: r.check,
        by: r.by,
        detail: r.detail,
        // A safety failure is never the Copilot's to fix (FX-6): the safety team's.
        fixable: r.by !== 'safety',
      }));
    const lines =
      step.kind === 'fix'
        ? [
            ...(last
              ? [t('FX-3', { n: last.failing.length - failing.length })]
              : []),
            t('FX-1', { n: failing.length }),
          ]
        : step.why === 'improved_nothing'
          ? [t('FX-4')]
          : step.why === 'three_rounds'
            ? [t('FX-5')]
            : [];
    return {
      ok: true,
      round: round.round,
      tier,
      conversations: round.conversations,
      languages: round.languages,
      passed: round.passed,
      failed: round.failed,
      not_rated: round.notRated,
      failing: failingRows,
      publish_blocked: results.some((r) => r.blocksPublish),
      spent: Number(spent.toFixed(4)),
      // fix: propose one change card per fixable failing check, then test_bot again.
      // evidence: read_evidence and show it.
      next: step.kind === 'fix' ? 'fix' : 'evidence',
      fix_round: step.kind === 'fix' ? step.round : null,
      lines,
    };
  }

  private fresh(plan: BotPlan | null, tier: VerifyTier): VerifyState {
    return {
      bot: plan?.bot ?? '',
      tier,
      rounds: [],
      results: [],
      languageOf: {},
      fixes: [],
      stopped: null,
      since: plan?.at ?? new Date().toISOString(),
      spent: 0,
    };
  }

  /** read_evidence: the evidence card, built by code from receipts and the latest results. */
  async evidence(
    deps: CopilotCoreDeps,
    claims: CopilotRunClaims,
    args: Record<string, any>,
  ) {
    const member = await deps.access.assertMember(
      claims.chatbotId,
      claims.userId,
    );
    const language = this.languageOf(args);
    const session = await this.session(deps, claims);
    const planLeft = (session.plan?.parts ?? [])
      .filter((p) => p.byHand || p.status === 'skipped')
      .map(partLine);
    const evidence = buildEvidence({
      bot: session.state?.bot || session.plan?.bot || '',
      state: session.state,
      receipts: await this.receipts(deps, claims, session.metadata),
      planLeft,
    });
    // Publish is the owner's (Stop 1, decision 4), after the safety check.
    const view = renderEvidence(evidence, session.state, language, {
      canPublish: member.isAuthor,
      publisher: 'the owner',
    });
    return { ok: true, evidence, ...view };
  }
}
