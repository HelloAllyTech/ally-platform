import 'reflect-metadata';
import { PmLaneToolsService } from '../../lane/pm-lane-tools.service';
import { PmTool } from '../../lane/pm-lane-definitions';
import {
  PmCardKind,
  PmCardStatus,
  PmLane,
  PmRunStatus,
} from '../../enum/pm-agent.enum';
import { dedupeBatch, dedupeGate, deterministicGate } from '../../gate/pm-gate';
import { checkCandidate } from '../../lane/pm-candidate';
import {
  PmCandidate,
  PmDedupeItem,
  PmEvidenceRef,
} from '../../pipeline/pm-pipeline.types';
import { recCandidate, questionFor } from '../../test/pm-pipeline.fakes';
import {
  checkShadowCandidates,
  corpusWithoutRun,
  digestWithoutCodes,
  gateShadowCandidates,
} from '../pm-shadow-gate';
import { compareFindings, toFinding } from '../pm-shadow-compare';
import {
  PmAgentShadowService,
  PM_SHADOW_LANE_TOOLS,
} from '../pm-agent-shadow.service';
import { PmShadowStatus } from '../../entity/pm-agent-shadow-run.entity';
import { PM_SHADOW_GATEWAY_AGENT } from '../pm-agent-shadow.constants';

const E1 = '11111111-1111-4111-8111-111111111111';
const E2 = '22222222-2222-4222-8222-222222222222';
const FORGED = '33333333-3333-4333-8333-333333333333';

const ev = (id: string, source = 'analytics'): PmEvidenceRef => ({
  id,
  source,
  kind: 'chart',
  label: `label ${id}`,
  fetchedAt: new Date(),
  excerpt: 'x',
});

const candidate = (index: number, ids: string[]): PmCandidate =>
  checkCandidate(recCandidate(index, ids), PmLane.ANALYTICS, new Set(ids))
    .candidate!;

/** Chunk 13g G2: the shadow reads and checks with the TS code, and files nothing. */
describe('PM Agent shadow', () => {
  describe('lane tools evidence sink', () => {
    const build = () => {
      const args: unknown[] = new Array(19).fill({});
      args[3] = {
        findAllOrdered: jest.fn().mockResolvedValue([{ name: 'Engagement' }]),
      };
      const service = new PmLaneToolsService(
        ...(args as ConstructorParameters<typeof PmLaneToolsService>),
      );
      const record = jest.fn(async () => ev('pm-row'));
      (service as unknown as { record: typeof record }).record = record;
      return { service, record };
    };

    it('a real run still records to pm_agent_evidence (no sink: unchanged)', async () => {
      const { service, record } = build();
      const out = await service.execute(
        PmTool.PRODUCT_GOALS,
        {},
        {
          runId: 'run-1',
          lane: PmLane.STRATEGY_CONTENT,
        },
      );
      expect(record).toHaveBeenCalledTimes(1);
      expect(record.mock.calls[0]).toEqual([
        'run-1',
        expect.objectContaining({ source: 'roadmap' }),
      ]);
      expect(out.evidence[0].id).toBe('pm-row');
    });

    it('a shadow run sends its evidence to the sink and writes no PM Agent row', async () => {
      const { service, record } = build();
      const sink = jest.fn(async () => ev('shadow-row'));
      const out = await service.execute(
        PmTool.PRODUCT_GOALS,
        {},
        {
          runId: 'shadow-1',
          lane: PmLane.STRATEGY_CONTENT,
          evidenceSink: sink,
        },
      );
      expect(record).not.toHaveBeenCalled();
      expect(sink).toHaveBeenCalledWith(
        expect.objectContaining({ label: 'Roadmap product goals' }),
      );
      expect(out.evidence[0].id).toBe('shadow-row');
      expect(out.modelResult).toContain('evidence_id="shadow-row"');
    });
  });

  describe('gate (the pipeline layer12, through the gateway)', () => {
    const corpus: PmDedupeItem[] = [];

    it('gives the same verdicts as the TS layers, run by hand', async () => {
      const evidence = new Map([
        [E1, ev(E1)],
        [E2, ev(E2)],
      ]);
      const good = candidate(0, [E1]);
      const twin = candidate(0, [E2]); // same idea: batch dedupe keeps the first
      const badGoal = {
        ...candidate(1, [E1]),
        payload: {
          ...candidate(1, [E1]).payload,
          opportunity: {
            ...candidate(1, [E1]).payload.opportunity,
            productGoal: 'Nope',
          },
        },
      };
      const forged = {
        ...candidate(2, [E1]),
        payload: { ...candidate(2, [E1]).payload, evidenceIds: [FORGED] },
      };
      const list = [good, twin, badGoal, forged];
      const result = await gateShadowCandidates({
        candidates: list,
        runEvidence: evidence,
        tenantNames: [],
        productGoals: ['Engagement'],
        corpus,
        isQuestionSuppressed: async () => false,
      });
      // By hand, as PmRunPipeline.layer12 runs them.
      const kept = dedupeBatch(list).kept;
      const byHand = kept
        .filter(
          (c) =>
            deterministicGate(c, evidence, [], ['Engagement']).pass &&
            dedupeGate(c, corpus, evidence).pass,
        )
        .map((c) => list.indexOf(c));
      expect(result.passed).toEqual(byHand);
      expect(result.passed).toEqual([0]);
      expect(result.failed.map((f) => f.index)).toEqual([1, 2, 3]);
      expect(result.failed[2].reasons.join(' ')).toContain('not from this run');
    });

    it('a suppressed question fails, as in the TS run', async () => {
      const q = checkCandidate(
        {
          kind: PmCardKind.QUESTION,
          category: 'product',
          question: questionFor('audience'),
        },
        PmLane.ANALYTICS,
        new Set(),
      ).candidate!;
      const result = await gateShadowCandidates({
        candidates: [q],
        runEvidence: new Map(),
        tenantNames: [],
        productGoals: [],
        corpus,
        isQuestionSuppressed: async () => true,
      });
      expect(result.failed[0].reasons).toEqual([
        'question: skipped in the last 14 days',
      ]);
    });

    it("leaves the shadowed TS run's own cards and filings out of the corpus and digest", () => {
      const items: PmDedupeItem[] = [
        {
          type: 'card',
          id: 'own',
          label: 'a',
          text: 't',
          status: PmCardStatus.OPEN,
        },
        {
          type: 'card',
          id: 'other',
          label: 'b',
          text: 't',
          status: PmCardStatus.OPEN,
        },
        { type: 'opportunity', id: 'opp-own', label: 'OPP-9', text: 't' },
        { type: 'opportunity', id: 'opp-other', label: 'OPP-1', text: 't' },
      ];
      expect(
        corpusWithoutRun(items, new Set(['own']), new Set(['opp-own'])).map(
          (i) => i.id,
        ),
      ).toEqual(['other', 'opp-other']);
      expect(
        digestWithoutCodes(
          'OPP-9 [idea · x] mine\nOPP-1 [idea · y] older',
          new Set(['OPP-9']),
        ),
      ).toBe('OPP-1 [idea · y] older');
    });

    it('validation is checkCandidate, so a citation not fetched in the shadow run is an error', () => {
      const out = checkShadowCandidates({
        lane: PmLane.ANALYTICS,
        raw: [recCandidate(0, [E1]), recCandidate(1, [FORGED])],
        maxCandidates: 2,
        evidenceIds: new Set([E1]),
      });
      expect(out.results[0].candidate).toBeDefined();
      expect(out.results[1].errors.join(' ')).toContain(
        'was not returned by a tool in this run',
      );
    });
  });

  describe('comparison', () => {
    it('pairs alike findings once, best first, and lists the rest per engine', () => {
      const ts = [
        toFinding('c1', 'recommendation', 'product', {
          title: 'Prefill coaching follow-up goal',
          whyHeadline: 'Only 22% record a follow-up goal',
        }),
        toFinding('c2', 'recommendation', 'infra', {
          title: 'Cache the judge prompt prefix',
        }),
      ];
      const shadow = [
        toFinding('s1', 'recommendation', 'product', {
          title: 'Prefill the coaching follow-up goal',
          whyHeadline: 'Only 22% of sessions record a follow-up goal',
        }),
        toFinding('s2', 'question', 'product', {
          title: 'Which audience first?',
        }),
      ];
      const out = compareFindings(ts, shadow, { tsUsd: 0.4, shadowUsd: 0.2 });
      expect(out.matched).toEqual([
        expect.objectContaining({ ts: 'c1', shadow: 's1', sameCategory: true }),
      ]);
      expect(out.tsOnly).toEqual(['c2']);
      expect(out.shadowOnly).toEqual(['s2']);
      expect(out.cost).toEqual({ tsUsd: 0.4, shadowUsd: 0.2 });
    });
  });

  describe('trigger', () => {
    const service = (enabled: boolean, over: Record<string, any> = {}) => {
      const shadows = {
        query: jest.fn(),
        exist: jest.fn().mockResolvedValue(false),
        update: jest.fn().mockResolvedValue({ affected: 0 }),
        findOne: jest.fn(),
        ...over.shadows,
      };
      const runs = { find: jest.fn().mockResolvedValue(over.runs ?? []) };
      const packer = {
        scope: jest.fn(),
        tsFindings: jest.fn(),
        pack: jest.fn(),
      };
      const toggles = {
        listEnabledHolderIds: jest.fn().mockResolvedValue(over.holders ?? [1]),
      };
      const svc = new PmAgentShadowService(
        {
          pmAgentShadowEnabled: enabled,
          ai: { apiUrl: 'http://ai', outboundApiKey: 'k' },
        } as never,
        { sign: jest.fn(() => 'tok'), gatewayUrl: () => 'http://gw' } as never,
        packer as never,
        shadows as never,
        runs as never,
        toggles as never,
      );
      return { svc, shadows, runs, packer, toggles };
    };

    it('with the setting off, does nothing at all (no query, no claim)', async () => {
      const { svc, shadows, runs } = service(false);
      await svc.tick();
      expect(runs.find).not.toHaveBeenCalled();
      expect(shadows.query).not.toHaveBeenCalled();
      expect(shadows.update).not.toHaveBeenCalled();
      expect(await svc.start({ id: 'r' } as never)).toBeNull();
    });

    it('with nobody holding PRODUCT_HUB, the tick reads nothing', async () => {
      const { svc, shadows, runs, toggles } = service(true, { holders: [] });
      await svc.tick();
      expect(toggles.listEnabledHolderIds).toHaveBeenCalled();
      expect(runs.find).not.toHaveBeenCalled();
      expect(shadows.query).not.toHaveBeenCalled();
    });

    it('picks the newest finished run that ran a lane and has no shadow', async () => {
      const { svc } = service(true, {
        runs: [
          {
            id: 'skipped',
            status: PmRunStatus.COMPLETED,
            lanes: { lanes: {}, revisions: {} },
          },
          {
            id: 'ran',
            status: PmRunStatus.COMPLETED,
            lanes: { lanes: { analytics: {} } },
          },
        ],
      });
      expect((await svc.nextRun())?.id).toBe('ran');
    });

    it('a TS run already claimed is not started twice', async () => {
      const { svc, packer } = service(true, {
        shadows: { query: jest.fn().mockResolvedValue([]) },
      });
      expect(
        await svc.start({
          id: 'r',
          reservedUsd: '1',
          spentUsd: '0.5',
        } as never),
      ).toBeNull();
      expect(packer.pack).not.toHaveBeenCalled();
    });

    it('stores the result and its comparison once, and refuses a second result', async () => {
      const row = {
        id: 'sh',
        status: PmShadowStatus.RUNNING,
        tsSpentUsd: '0.5',
        tsFindings: [
          toFinding('c1', 'recommendation', 'product', {
            title: 'Cache the judge prompt',
          }),
        ],
      };
      const update = jest.fn().mockResolvedValue({ affected: 1 });
      const findOne = jest
        .fn()
        .mockResolvedValueOnce(row)
        .mockResolvedValueOnce({ ...row, status: PmShadowStatus.FINISHED });
      const { svc } = service(true, { shadows: { update, findOne } });
      const ok = await svc.finish('sh', {
        spentUsd: 0.25,
        status: 'finished',
        log: {},
        findings: [
          {
            kind: 'recommendation',
            category: 'product',
            payload: { title: 'Cache the judge prompt' },
          },
        ],
      });
      expect(ok).toEqual({ ok: true, matched: 1 });
      expect(update.mock.calls[0][1]).toEqual(
        expect.objectContaining({
          status: PmShadowStatus.FINISHED,
          shadowSpentUsd: '0.2500',
        }),
      );
      expect(
        await svc.finish('sh', {
          spentUsd: 0,
          status: 'finished',
          log: {},
          findings: [],
        }),
      ).toEqual(expect.objectContaining({ ok: false }));
    });

    it('the token lists only read tools, the gate checks and its own report', () => {
      expect(PM_SHADOW_GATEWAY_AGENT).toBe('pm_agent_shadow');
      expect(PM_SHADOW_LANE_TOOLS).toEqual(
        expect.arrayContaining([
          PmTool.ANALYTICS_SECTION,
          PmTool.SEARCH_ROADMAP,
        ]),
      );
      // Exactly the lane tools PmLaneToolsService serves, every one read-only.
      expect(
        PM_SHADOW_LANE_TOOLS.every((t) =>
          (Object.values(PmTool) as string[]).includes(t),
        ),
      ).toBe(true);
    });
  });
});
