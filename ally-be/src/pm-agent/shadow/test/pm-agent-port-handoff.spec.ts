import 'reflect-metadata';
import { randomUUID } from 'crypto';
import axios from 'axios';
import {
  PmCardCategory,
  PmCardKind,
  PmFeedbackStatus,
  PmRunStatus,
  PmRunTrigger,
} from '../../enum/pm-agent.enum';
import { PmAgentCard } from '../../entity/pm-agent-card.entity';
import { PmShadowStatus } from '../../entity/pm-agent-shadow-run.entity';
import { PmRunPipeline } from '../../pipeline/pm-run-pipeline';
import { PmPortHandOff } from '../../pipeline/pm-pipeline.types';
import { PmAgentRunService } from '../../service/pm-agent-run.service';
import { PmAgentSchedulerService } from '../../service/pm-agent-scheduler.service';
import { plainStopReason } from '../../util/pm-run-funnel.util';
import {
  FakeLlm,
  FakePipelineStore,
  FakeToolbox,
  recCandidate,
  researchThenSubmit,
  settingsRow,
} from '../../test/pm-pipeline.fakes';
import { PmAgentPortHandOffService } from '../pm-agent-port-handoff.service';
import { PmAgentShadowService } from '../pm-agent-shadow.service';

jest.mock('axios');

const seeded = () => {
  let s = 11;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
};

let ideaIndex = 0;
const twoPerLane = researchThenSubmit((ids) => [
  recCandidate(ideaIndex++, ids, PmCardCategory.PRODUCT),
  recCandidate(ideaIndex++, ids, PmCardCategory.PRODUCT),
]);

/** A hand-off fake: `active` as given, records what it was asked. */
const fakeHandOff = (active: boolean, committed = 0) => {
  const started: any[] = [];
  const handOff: PmPortHandOff & { started: any[]; asked: number } = {
    started,
    asked: 0,
    active: async () => {
      handOff.asked += 1;
      return active;
    },
    start: async (run) => {
      started.push(run);
      return true;
    },
    committedUsd: async () => committed,
  };
  return handOff;
};

function harness(handOff?: PmPortHandOff) {
  const store = new FakePipelineStore();
  const llm = new FakeLlm(twoPerLane);
  const toolbox = new FakeToolbox();
  const pipeline = new PmRunPipeline({
    store,
    llm,
    toolbox,
    context: {
      sharedContext: async (settings) => ({
        mandate: settings.mandate,
        strategy: 'Grow learner retention.',
        productMap: 'Roleplay, Scribe, Courses',
        roadmap: '',
        productGoals: ['Engagement', 'Quality'],
      }),
    },
    events: { cardUpdated: () => undefined, stateUpdated: () => undefined },
    rng: seeded(),
    handOff,
  });
  const run = (over: Record<string, unknown> = {}) =>
    pipeline.start({
      trigger: PmRunTrigger.MANUAL,
      userId: 7,
      background: false,
      ...over,
    });
  return { store, llm, toolbox, run };
}

const pendingFeedback = (store: FakePipelineStore) =>
  store.feedback.push({
    id: 'fb1',
    cardId: 'c0',
    text: 'Make it smaller',
    chips: [],
    reviseNow: false,
    createdAt: new Date(),
    card: {
      id: 'c0',
      kind: PmCardKind.RECOMMENDATION,
      category: PmCardCategory.PRODUCT,
      payload: {},
      version: 1,
    } as unknown as PmAgentCard,
    status: PmFeedbackStatus.PENDING,
  });

beforeEach(() => {
  ideaIndex = 0;
  jest.clearAllMocks();
});

/** Chunk 13g G6: the switch that retires the TS PM Agent. Off, nothing changes. */
describe('G6: PM Agent hand-off to the port', () => {
  describe('switch off: the TS agent is unchanged', () => {
    it('an inactive hand-off gives the same run as no hand-off at all', async () => {
      const plain = harness();
      const off = harness(fakeHandOff(false));
      for (const h of [plain, off]) pendingFeedback(h.store);
      const a = await plain.run();
      const b = await off.run();
      const ra = plain.store.runs.find((r) => r.id === a.runId)!;
      const rb = off.store.runs.find((r) => r.id === b.runId)!;
      expect(rb.status).toBe(ra.status);
      expect(rb.stopReason).toBe(ra.stopReason);
      expect(rb.cardsCreated).toBe(ra.cardsCreated);
      expect(rb.spentUsd).toBe(ra.spentUsd);
      expect(off.store.cards.length).toBe(plain.store.cards.length);
      expect(off.store.cards.length).toBeGreaterThan(0);
      expect(off.store.outbox.length).toBe(plain.store.outbox.length);
      expect(off.llm.calls.length).toBe(plain.llm.calls.length);
      expect(off.store.feedback[0].status).toBe(plain.store.feedback[0].status);
      expect((rb.lanes as any).handedOffToPort).toBeUndefined();
    });

    it('the real hand-off service is inactive and query-free with PM_AGENT_PORT_PRIMARY unset', async () => {
      const toggles = { listEnabledHolderIds: jest.fn() };
      const dataSource = { query: jest.fn() };
      const shadow = { start: jest.fn() };
      const svc = new PmAgentPortHandOffService(
        { pmAgentPortPrimary: false } as never,
        toggles as never,
        shadow as never,
        dataSource as never,
      );
      expect(await svc.active()).toBe(false);
      expect(await svc.committedUsd(new Date())).toBe(0);
      expect(toggles.listEnabledHolderIds).not.toHaveBeenCalled();
      expect(dataSource.query).not.toHaveBeenCalled();
    });

    it('Revise now and the outbox drain run as before', async () => {
      const store = new FakePipelineStore();
      const svc = new PmAgentRunService(
        store as never,
        new FakeLlm(twoPerLane) as never,
        new FakeToolbox() as never,
        { sharedContext: async () => ({}) } as never,
        {
          cardUpdated: () => undefined,
          stateUpdated: () => undefined,
        } as never,
        undefined,
        fakeHandOff(false) as never,
      );
      // Disabled settings: the TS guard answers, not the hand-off.
      store.settings = settingsRow({ enabled: false });
      expect((await svc.reviseNow('fb1', 7)).reason).toBe('disabled');

      const runner = {
        connect: jest.fn(),
        query: jest.fn().mockResolvedValue([{ locked: true }]),
        release: jest.fn().mockResolvedValue(undefined),
      };
      const filing = { drain: jest.fn().mockResolvedValue(0) };
      const scheduler = new PmAgentSchedulerService(
        { createQueryRunner: () => runner } as never,
        filing as never,
        {} as never,
        fakeHandOff(false) as never,
      );
      await scheduler.drainOutbox();
      expect(filing.drain).toHaveBeenCalledTimes(1);
    });

    it('the shadow tick still does nothing with both settings off', async () => {
      const { svc, shadows, runs } = shadowHarness({});
      await svc.tick();
      expect(runs.find).not.toHaveBeenCalled();
      expect(shadows.update).not.toHaveBeenCalled();
      expect(
        await svc.start({ id: 'r' } as never, { primary: true }),
      ).toBeNull();
    });
  });

  describe('switch on', () => {
    it('the run keeps its guard and lane choice, runs no TS lane, makes no card and files nothing', async () => {
      const handOff = fakeHandOff(true);
      const h = harness(handOff);
      pendingFeedback(h.store);
      const result = await h.run();
      expect(result.started).toBe(true);
      const run = h.store.runs.find((r) => r.id === result.runId)!;
      expect(run.status).toBe(PmRunStatus.COMPLETED);
      expect(run.stopReason).toBe('handed_off');
      expect(run.spentUsd).toBe('0.0000');
      expect(run.cardsCreated).toBe(0);
      expect(h.llm.calls).toHaveLength(0);
      expect(h.toolbox.calls).toHaveLength(0);
      expect(h.store.cards).toHaveLength(0);
      expect(h.store.outbox).toHaveLength(0);
      // Revisions are feedback on TS cards: they wait, unclaimed.
      expect(h.store.feedback[0].status).toBe(PmFeedbackStatus.PENDING);
      // The port gets the run with the lanes the TS guard chose.
      expect(handOff.started).toHaveLength(1);
      const lanes = (handOff.started[0].lanes as any).lanes;
      expect(Object.keys(lanes).length).toBeGreaterThan(0);
      expect((handOff.started[0].lanes as any).handedOffToPort).toBe(true);
      expect(plainStopReason('handed_off')).toMatch(/Product Hub/);
    });

    it("the port's spend counts against the PM Agent's monthly budget", async () => {
      const handOff = fakeHandOff(true, 100);
      const h = harness(handOff);
      h.store.settings = settingsRow({ monthlyBudgetUsd: '100' });
      const result = await h.run();
      expect(result).toEqual(
        expect.objectContaining({ started: false, reason: 'budget_exhausted' }),
      );
      expect(handOff.started).toHaveLength(0);
    });

    it('Revise now is refused; the outbox drain pauses without taking its lock', async () => {
      const store = new FakePipelineStore();
      const svc = new PmAgentRunService(
        store as never,
        new FakeLlm(twoPerLane) as never,
        new FakeToolbox() as never,
        { sharedContext: async () => ({}) } as never,
        {
          cardUpdated: () => undefined,
          stateUpdated: () => undefined,
        } as never,
        undefined,
        fakeHandOff(true) as never,
      );
      expect(await svc.reviseNow('fb1', 7)).toEqual({
        started: false,
        reason: 'handed_off',
      });
      expect(store.runs).toHaveLength(0);

      const createQueryRunner = jest.fn();
      const filing = { drain: jest.fn() };
      const scheduler = new PmAgentSchedulerService(
        { createQueryRunner } as never,
        filing as never,
        {} as never,
        fakeHandOff(true) as never,
      );
      await scheduler.drainOutbox();
      expect(createQueryRunner).not.toHaveBeenCalled();
      expect(filing.drain).not.toHaveBeenCalled();
    });

    it('the hand-off service is active only while someone holds PRODUCT_HUB', async () => {
      const holders = jest
        .fn()
        .mockResolvedValueOnce([])
        .mockResolvedValue([1]);
      const query = jest.fn().mockResolvedValue([{ usd: '1.2500' }]);
      const svc = new PmAgentPortHandOffService(
        { pmAgentPortPrimary: true } as never,
        { listEnabledHolderIds: holders } as never,
        { start: jest.fn() } as never,
        { query } as never,
      );
      expect(await svc.active()).toBe(false);
      expect(await svc.active()).toBe(true);
      expect(await svc.committedUsd(new Date())).toBe(1.25);
      expect(query.mock.calls[0][0]).toContain(`"inputs"->>'primary'`);
    });
  });

  describe('the port as the PM Agent (shadow service, primary)', () => {
    it('starts with PM_AGENT_PORT_PRIMARY alone, marks the claim primary, and reads no TS findings', async () => {
      (axios.post as jest.Mock).mockResolvedValue({ status: 202 });
      const { svc, shadows, packer } = shadowHarness({ primary: true });
      shadows.query.mockResolvedValue([{ id: 'sh1' }]);
      const id = await svc.start(
        {
          id: randomUUID(),
          reservedUsd: '5',
          spentUsd: '0',
          lanes: { lanes: { analytics: { handedOff: true } } },
        } as never,
        { primary: true },
      );
      expect(id).toBe('sh1');
      expect(shadows.query.mock.calls[0][1][3]).toBe('{"primary":true}');
      expect(packer.tsFindings).not.toHaveBeenCalled();
      expect(shadows.update.mock.calls[0][1].inputs).toEqual(
        expect.objectContaining({ primary: true }),
      );
      // A plain shadow still needs PM_AGENT_SHADOW_ENABLED.
      expect(await svc.start({ id: 'x' } as never)).toBeNull();
    });

    it('a primary result copies its recommendations to the Hub as pm_agent notes, once each', async () => {
      const row = {
        id: 'sh1',
        status: PmShadowStatus.RUNNING,
        tsSpentUsd: '0',
        tsFindings: [],
        inputs: { primary: true },
      };
      const query = jest
        .fn()
        .mockResolvedValueOnce([{ id: 'n1' }])
        .mockResolvedValueOnce([]);
      const { svc } = shadowHarness({
        primary: true,
        shadows: {
          findOne: jest.fn().mockResolvedValue(row),
          update: jest.fn().mockResolvedValue({ affected: 1 }),
          query,
        },
      });
      const out = await svc.finish('sh1', {
        spentUsd: 0.4,
        status: 'finished',
        log: {},
        findings: [
          {
            kind: 'recommendation',
            category: 'product',
            payload: { title: 'Cache the judge prompt', problem: 'Slow' },
          },
          {
            kind: 'question',
            category: 'product',
            payload: { title: 'Who owns Scribe?' },
          },
          {
            kind: 'recommendation',
            category: 'cost',
            payload: { title: 'Already copied' },
          },
        ],
      });
      expect(out).toEqual({ ok: true, matched: 0, notes: 1 });
      expect(query).toHaveBeenCalledTimes(2);
      const [sql, params] = query.mock.calls[0];
      expect(sql).toContain('"product_hub_notes"');
      expect(sql).toContain("'pm_agent'");
      expect(sql).toContain('ON CONFLICT ("sourceRef")');
      expect(params[0]).toContain('Cache the judge prompt');
      expect(params[1]).toBe('pm_port:sh1:1');
      expect(query.mock.calls[1][1][1]).toBe('pm_port:sh1:3');
    });

    it('a shadow (not primary) result writes no Hub note', async () => {
      const query = jest.fn();
      const { svc } = shadowHarness({
        shadow: true,
        shadows: {
          findOne: jest.fn().mockResolvedValue({
            id: 'sh2',
            status: PmShadowStatus.RUNNING,
            tsSpentUsd: '0',
            tsFindings: [],
            inputs: {},
          }),
          update: jest.fn().mockResolvedValue({ affected: 1 }),
          query,
        },
      });
      await svc.finish('sh2', {
        spentUsd: 0,
        status: 'finished',
        log: {},
        findings: [
          {
            kind: 'recommendation',
            category: 'product',
            payload: { title: 'X' },
          },
        ],
      });
      expect(query).not.toHaveBeenCalled();
    });

    it('a handed-off run is never picked up as a shadow; the tick only sweeps stale rows when the shadow is off', async () => {
      const { svc, runs, shadows } = shadowHarness({
        shadow: true,
        runs: [
          {
            id: 'handed',
            status: PmRunStatus.COMPLETED,
            lanes: { lanes: { analytics: {} }, handedOffToPort: true },
          },
        ],
      });
      expect(await svc.nextRun()).toBeNull();
      expect(shadows.exist).not.toHaveBeenCalled();

      const primaryOnly = shadowHarness({ primary: true });
      await primaryOnly.svc.tick();
      expect(primaryOnly.shadows.update).toHaveBeenCalledTimes(1); // failStale
      expect(primaryOnly.runs.find).not.toHaveBeenCalled();
      expect(runs.find).toHaveBeenCalledTimes(1);
    });
  });
});

function shadowHarness(opts: {
  shadow?: boolean;
  primary?: boolean;
  runs?: unknown[];
  shadows?: Record<string, unknown>;
}) {
  const shadows: Record<string, jest.Mock> = {
    query: jest.fn(),
    exist: jest.fn().mockResolvedValue(false),
    update: jest.fn().mockResolvedValue({ affected: 0 }),
    findOne: jest.fn(),
    ...(opts.shadows as Record<string, jest.Mock>),
  };
  const runs = { find: jest.fn().mockResolvedValue(opts.runs ?? []) };
  const packer = {
    scope: jest.fn().mockResolvedValue({ cardIds: [], opportunityCodes: [] }),
    tsFindings: jest.fn().mockResolvedValue([]),
    pack: jest.fn().mockResolvedValue({ body: {}, summary: { lanes: [] } }),
  };
  const svc = new PmAgentShadowService(
    {
      pmAgentShadowEnabled: Boolean(opts.shadow),
      pmAgentPortPrimary: Boolean(opts.primary),
      ai: { apiUrl: 'http://ai', outboundApiKey: 'k' },
    } as never,
    { sign: jest.fn(() => 'tok'), gatewayUrl: () => 'http://gw' } as never,
    packer as never,
    shadows as never,
    runs as never,
    { listEnabledHolderIds: jest.fn().mockResolvedValue([1]) } as never,
  );
  return { svc, shadows, runs, packer };
}
