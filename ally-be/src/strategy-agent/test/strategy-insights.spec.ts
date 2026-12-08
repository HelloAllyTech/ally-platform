import { STRATEGY_INSIGHT } from '../constants/strategy-agent.constants';
import { rankCandidates } from '../engine/strategy-ranker';
import {
  cleanInsight,
  cleanQuestionDraft,
  INSIGHT_RULES,
  INTERPRET_TOOL,
  QUESTIONS_TOOL,
  SOURCED_INSIGHT_KINDS,
} from '../engine/strategy-schemas';
import {
  StrategyAnswerKind,
  StrategyInsightKind,
  StrategyQuestionFormat,
  StrategyQuestionOrigin,
} from '../enum/strategy-agent.enum';
import { StrategyPassesService } from '../service/strategy-passes.service';
import { insightView } from '../service/strategy-view.service';

/**
 * Chunk 19: every card also teaches the owner something. Code holds the rules a prompt can't: an
 * insight about Ally, its users or its market cites evidence that exists (rule 5), an insight that
 * cites nothing carries no percentages, and a bad insight never costs the owner a good question.
 */

const EV = '44444444-4444-4444-8444-444444444444';
const known = new Set([EV]);

const general = {
  kind: 'product',
  takeaway:
    'A wedge is the narrow first use that earns the right to the wider product.',
  detail:
    'Products that try to serve everyone at launch often serve no one well. A wedge picks one job ' +
    'and does it better than anything else.',
  concept: 'Wedge strategy',
};

const rawDraft = (insight: unknown) => ({
  text: 'Which buyer should Ally win first in the next twelve months?',
  why: 'It sets where to play.',
  topic: 'target buyer',
  affects: ['where_to_play'],
  format: StrategyQuestionFormat.PICK_ONE,
  options: [
    { id: 'a', label: 'Helplines', consequence: 'Training comes second.' },
    { id: 'b', label: 'Universities', consequence: 'Helplines wait.' },
  ],
  origin: { kind: StrategyQuestionOrigin.UNKNOWN },
  evidenceIds: [],
  impact: 0.9,
  ownerOnly: 0.9,
  readiness: 0.8,
  effort: 0.3,
  insight,
});

describe('cleanInsight', () => {
  it('keeps a general insight without evidence', () => {
    expect(cleanInsight(general, known)).toEqual({
      kind: StrategyInsightKind.PRODUCT,
      takeaway: general.takeaway,
      detail: general.detail,
      concept: 'Wedge strategy',
      evidenceIds: [],
    });
  });

  it.each([...SOURCED_INSIGHT_KINDS])(
    'drops a %s insight that cites no evidence that exists',
    (kind) => {
      const claim = {
        ...general,
        kind,
        takeaway: 'Most practice hours come from two partners.',
      };
      expect(cleanInsight(claim, known)).toBeNull();
      expect(
        cleanInsight({ ...claim, evidenceIds: ['ghost'] }, known),
      ).toBeNull();
      expect(
        cleanInsight({ ...claim, evidenceIds: ['ghost', EV] }, known)
          ?.evidenceIds,
      ).toEqual([EV]);
    },
  );

  it('drops a percentage nobody can trace, and keeps one from evidence', () => {
    const figure = {
      ...general,
      detail: 'About 70% of startups fail because they build for everyone.',
    };
    expect(cleanInsight(figure, known)).toBeNull();
    expect(
      cleanInsight({ ...figure, takeaway: 'Half of them, 50 percent.' }, known),
    ).toBeNull();
    expect(
      cleanInsight({ ...figure, evidenceIds: [EV] }, known),
    ).not.toBeNull();
  });

  it('drops an unknown kind, a missing insight and a takeaway too short to teach', () => {
    expect(cleanInsight({ ...general, kind: 'gossip' }, known)).toBeNull();
    expect(cleanInsight(undefined, known)).toBeNull();
    expect(cleanInsight('a string', known)).toBeNull();
    expect(
      cleanInsight({ ...general, takeaway: 'Be bold.' }, known),
    ).toBeNull();
  });

  it('trims every field to its limit', () => {
    const long = cleanInsight(
      {
        ...general,
        takeaway: 'x'.repeat(500),
        detail: 'y'.repeat(2000),
        concept: 'z'.repeat(200),
        evidenceIds: [EV, EV, EV, EV, EV, EV],
      },
      known,
    )!;
    expect(long.takeaway).toHaveLength(STRATEGY_INSIGHT.MAX_TAKEAWAY);
    expect(long.detail).toHaveLength(STRATEGY_INSIGHT.MAX_DETAIL);
    expect(long.concept).toHaveLength(STRATEGY_INSIGHT.MAX_CONCEPT);
    expect(long.evidenceIds.length).toBeLessThanOrEqual(
      STRATEGY_INSIGHT.MAX_EVIDENCE,
    );
  });
});

describe('a card and its insight', () => {
  const knownIds = {
    sectionKeys: new Set(['where_to_play']),
    evidenceIds: known,
  };

  it('stores the insight with the question', () => {
    expect(cleanQuestionDraft(rawDraft(general), knownIds)?.insight?.kind).toBe(
      StrategyInsightKind.PRODUCT,
    );
  });

  it('keeps a good question whose insight is unusable or missing', () => {
    const unsourced = cleanQuestionDraft(
      rawDraft({ ...general, kind: 'ally' }),
      knownIds,
    );
    expect(unsourced?.text).toContain('Which buyer');
    expect(unsourced).not.toHaveProperty('insight');
    expect(cleanQuestionDraft(rawDraft(undefined), knownIds)).not.toBeNull();
  });

  it('never changes how a card ranks: questions are judged on their own', () => {
    const withInsight = cleanQuestionDraft(rawDraft(general), knownIds)!;
    const without = cleanQuestionDraft(rawDraft(undefined), knownIds)!;
    const [a] = rankCandidates([withInsight], {});
    const [b] = rankCandidates([without], {});
    expect(a.breakdown).toEqual(b.breakdown);
  });

  it('asks every drafted card, and every follow-up, for an insight', () => {
    const draftOf = (tool: any, key: string) =>
      tool.input_schema.properties[key].items;
    for (const draft of [
      draftOf(QUESTIONS_TOOL, 'candidates'),
      draftOf(INTERPRET_TOOL, 'followUps'),
    ]) {
      expect(draft.required).toContain('insight');
      expect(draft.properties.insight.properties.kind.enum).toEqual(
        Object.values(StrategyInsightKind),
      );
    }
  });

  it('tells the drafter not to steer and not to invent figures', () => {
    expect(INSIGHT_RULES).toMatch(/never says or hints which option/i);
    expect(INSIGHT_RULES).toMatch(/never invent figures/i);
    expect(INSIGHT_RULES).toContain('<taught>');
  });
});

describe('insightView', () => {
  const chips = (ids: string[]) =>
    ids
      .filter((id) => id === EV)
      .map((id) => ({ id, sourceType: 'analytics', label: 'Usage' }));

  it('shows a general insight, with no sources needed', () => {
    expect(
      insightView(
        { ...general, kind: StrategyInsightKind.PRODUCT, evidenceIds: [] },
        chips,
      ),
    ).toEqual({
      kind: 'product',
      takeaway: general.takeaway,
      detail: general.detail,
      concept: 'Wedge strategy',
      evidence: [],
    });
  });

  it('hides an insight about Ally whose evidence can no longer be found', () => {
    const ally = {
      kind: StrategyInsightKind.ALLY,
      takeaway: 'Most practice happens on weekday evenings.',
      detail: '',
      evidenceIds: ['55555555-5555-4555-8555-555555555555'],
    };
    expect(insightView(ally, chips)).toBeNull();
    expect(
      insightView({ ...ally, evidenceIds: [EV] }, chips)?.evidence,
    ).toEqual([{ id: EV, sourceType: 'analytics', label: 'Usage' }]);
    expect(insightView(null, chips)).toBeNull();
  });
});

describe('the drafter sees what was already taught', () => {
  function build(feedOverrides: Record<string, unknown>) {
    const feed = {
      unprocessedAnswers: jest.fn(async () => [
        {
          id: '22222222-2222-4222-8222-222222222222',
          kind: StrategyAnswerKind.ANSWER,
          snapshot: { text: 'Who buys?', reading: 'Helplines', affects: [] },
          freeText: null,
          confidence: null,
          createdAt: new Date(),
        },
      ]),
      live: jest.fn(async () => []),
      bench: jest.fn(async () => []),
      supersede: jest.fn(async () => 0),
      markProcessed: jest.fn(async () => undefined),
      refill: jest.fn(async () => 0),
      ...feedOverrides,
    };
    const model = {
      snapshot: jest.fn(async () => ({ sections: [] })),
      applyChanges: jest.fn(async () => ({
        applied: [],
        blocked: [],
        touchedElementIds: [],
      })),
    };
    const service = new StrategyPassesService(
      {} as any,
      {} as any,
      model as any,
      {} as any,
      {} as any,
      {} as any,
      feed as any,
      {} as any,
      { get: jest.fn(async () => ({ models: {}, recheckDays: 30 })) } as any,
      {} as any,
      {} as any,
    );
    const structured = jest
      .spyOn(service as any, 'structured')
      .mockResolvedValue({
        status: 'ok',
        value: { changes: [], supersede: [] },
        costUsd: 0,
      });
    jest.spyOn(service as any, 'benchDrafts').mockResolvedValue(undefined);
    const ctx = {
      run: { id: 'run' },
      step: async (_name: string, fn: (log: () => void) => unknown) =>
        fn(() => undefined),
    };
    return { service, structured, feed, ctx };
  }

  it('sends recent insights and the insight rules with the fast pass', async () => {
    const { service, structured, ctx } = build({
      recentInsights: jest.fn(async () => [
        { kind: 'ai', takeaway: 'A model call costs money every time.' },
      ]),
    });
    await service.fastPass(ctx as any);
    const user = (structured.mock.calls[0][1] as { user: string }).user;
    expect(user).toContain(
      '<taught>\n- (ai) A model call costs money every time.\n</taught>',
    );
    expect(user).toContain(INSIGHT_RULES);
  });

  it("still processes the owner's answers when recent insights can't be read", async () => {
    const { service, structured, feed, ctx } = build({
      recentInsights: jest.fn(async () => {
        throw new Error('db down');
      }),
    });
    await service.fastPass(ctx as any);
    const user = (structured.mock.calls[0][1] as { user: string }).user;
    expect(user).toContain('<taught>\n(nothing yet)\n</taught>');
    expect(feed.markProcessed).toHaveBeenCalled();
  });
});
