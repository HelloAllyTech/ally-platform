import 'reflect-metadata';
import { ForbiddenException } from '@nestjs/common';
import { PmAgentAccessService } from '../service/pm-agent-access.service';
import { PmAgentBudgetService } from '../service/pm-agent-budget.service';
import { PmAgentRoadmapPort } from '../service/pm-agent-roadmap-port.service';
import { PmAgentStateService } from '../service/pm-agent-state.service';
import { PmAgentSettingsService } from '../service/pm-agent-settings.service';
import { pmIdeaStageOf, pmRoadmapStageOf } from '../util/pm-roadmap-stage.util';
import { buildRunFunnel, plainDropReason } from '../util/pm-run-funnel.util';
import {
  PM_MANUAL_RUN_COOLDOWN_MS,
  PM_MANUAL_RUN_DAILY_CAP,
} from '../constants/pm-agent.constants';

describe('PmAgentAccessService (US-52): rights follow the Roadmap role', () => {
  const access = (role: string) =>
    new PmAgentAccessService({ roleOf: async () => role } as never);

  it.each([
    ['none', false, false, false],
    ['viewer', true, false, false],
    ['idea', true, true, false],
    ['builder', true, true, false],
    ['owner', true, true, true],
  ])(
    '%s: read %s, review %s, configure %s',
    async (role, read, review, config) => {
      const check = async (fn: () => Promise<void>) =>
        fn().then(
          () => true,
          (error) => {
            expect(error).toBeInstanceOf(ForbiddenException);
            return false;
          },
        );
      const a = access(role);
      expect(await check(() => a.assertRead(1))).toBe(read);
      expect(await check(() => a.assertReview(1))).toBe(review);
      expect(await check(() => a.assertConfigure(1))).toBe(config);
    },
  );
});

describe('PmAgentRoadmapPort.file (US-11, US-51)', () => {
  it('lands the idea in review, records the accepter apart from the author, and tells the Owners', async () => {
    const query = jest.fn().mockResolvedValue(undefined);
    const deliver = jest.fn().mockResolvedValue([9]);
    const create = jest
      .fn()
      .mockResolvedValue({ id: 'opp-1', code: 'OPP-0901' });
    const services = new Map<string, unknown>();
    const moduleRef = {
      get: (token: { name: string }) => services.get(token.name),
    };
    const port = new PmAgentRoadmapPort(
      moduleRef as never,
      {} as never,
      {} as never,
      { query } as never,
    );
    services.set('RoadmapOpportunityService', { create });
    services.set('RoadmapReadinessTokenService', { issue: () => 'token' });
    services.set('RoadmapInboxService', { deliver });

    const out = await port.file({
      userId: 7,
      cardId: 'card-1',
      description: 'Show streaks.\nMore detail',
      productGoal: 'Activation',
      effort: 's' as never,
    });

    expect(out).toEqual({ id: 'opp-1', code: 'OPP-0901' });
    expect(create).toHaveBeenCalledWith(
      7,
      expect.anything(),
      expect.objectContaining({ source: 'pm_agent' }),
    );
    expect(query).toHaveBeenCalledWith(
      expect.stringContaining('"reviewState" = $2, "acceptedBy" = $3'),
      ['opp-1', 'pending', 7],
    );
    // No actor: an Owner who accepted the card is told too.
    expect(deliver).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: 'submitted',
        itemId: 'opp-1',
        payload: expect.objectContaining({ source: 'pm_agent' }),
      }),
    );
    expect(deliver.mock.calls[0][0].actorUserId).toBeUndefined();
  });
});

describe('pmRoadmapStageOf (US-20)', () => {
  const base = {
    reviewState: 'accepted',
    opportunityStage: 'new',
    sessionPlanStage: null,
    planningStarted: false,
  };
  it.each([
    [{ reviewState: 'pending' }, 'submitted'],
    [{ reviewState: null }, 'accepted'],
    [{ planningStarted: true }, 'planning'],
    [{ sessionPlanStage: 'ready' }, 'planning'],
    [{ sessionPlanStage: 'building' }, 'building'],
    [{ opportunityStage: 'released' }, 'shipped'],
    [{ reviewState: 'declined' }, 'declined'],
    [{ sessionPlanStage: 'closed' }, 'closed'],
    [{ opportunityStage: 'archived' }, 'closed'],
    // Declined wins over a pending state left behind.
    [{ reviewState: 'declined', sessionPlanStage: 'prd' }, 'declined'],
  ])('%j → %s', (over, expected) => {
    expect(pmRoadmapStageOf({ ...base, ...over } as never)).toBe(expected);
  });
});

describe("pmIdeaStageOf (US-01): the card reads the Roadmap's one stage word", () => {
  const base = {
    reviewState: 'accepted',
    opportunityStage: 'new',
    sessionPlanStage: null,
    planningStarted: false,
  };
  it.each([
    [{ reviewState: 'pending' }, 'drafted'],
    [{ reviewState: null }, 'planning'],
    [{ planningStarted: true }, 'planning'],
    [{ planningStarted: true, planClosed: true }, 'planned'],
    [{ sessionPlanStage: 'ready' }, 'planned'],
    [{ planningStarted: true, outsideWork: true }, 'building'],
    [{ sessionPlanStage: 'building' }, 'building'],
    [{ opportunityStage: 'released' }, 'released'],
    [{ reviewState: 'declined' }, 'not_pursuing'],
    [{ sessionPlanStage: 'closed' }, 'not_pursuing'],
    [{ opportunityStage: 'archived' }, 'not_pursuing'],
  ])('%j → %s', (over, expected) => {
    expect(pmIdeaStageOf({ ...base, ...over } as never)).toBe(expected);
  });
});

describe('run funnel in plain words (US-47)', () => {
  it('names the top drop reasons and the filters each candidate passed', () => {
    const funnel = buildRunFunnel(
      {
        cardsCreated: 0,
        stopReason: 'no_candidates',
        lanes: {
          lanes: {
            analytics: { outcome: 'ok', candidates: 2, discarded: 0 },
            ux_signals: { outcome: 'ok', candidates: 1, discarded: 1 },
          },
        },
      },
      [
        {
          detail: {
            layer: 'deterministic+dedupe',
            passed: 1,
            failed: [
              {
                title: 'a',
                reasons: [
                  'duplicate: like rejected card "x", with no new evidence',
                ],
              },
              {
                title: 'b',
                reasons: ['duplicate: already on the roadmap as OPP-0001'],
              },
            ],
          },
        },
        {
          detail: {
            layer: 'critic',
            passed: 0,
            failed: [
              { title: 'c', reasons: ['roadmap_not_ready: strategic_fit'] },
            ],
          },
        },
      ],
    );
    expect(funnel.proposed).toBe(3);
    expect(funnel.afterChecks).toBe(1);
    expect(funnel.afterCritic).toBe(0);
    expect(funnel.dropped.map((d) => d.reason)).toEqual(
      expect.arrayContaining([
        'Like an idea you rejected before, with nothing new behind it',
        'Already on the roadmap',
        'Did not meet the roadmap filing checklist',
      ]),
    );
    expect(funnel.summary).toContain('found nothing new');
    expect(funnel.summary).not.toContain('no_candidates');
  });

  it('never prints a raw reason code', () => {
    expect(plainDropReason('something unexpected')).toBe(
      'Did not pass the reviewer',
    );
  });
});

describe('Run now limits (US-47)', () => {
  const now = new Date('2026-11-28T08:00:00Z');
  it('allows the first run of the day', () => {
    expect(PmAgentStateService.manualRunLimit([], now)).toBeNull();
  });
  it('refuses a second click inside the cooldown and says when to come back', () => {
    const last = new Date(now.getTime() - 60_000);
    const limit = PmAgentStateService.manualRunLimit(
      [{ startedAt: last }],
      now,
    );
    expect(limit?.reason).toBe('cooldown');
    expect(limit?.retryAt.getTime()).toBe(
      last.getTime() + PM_MANUAL_RUN_COOLDOWN_MS,
    );
  });
  it('allows another once the cooldown has passed', () => {
    const last = new Date(now.getTime() - PM_MANUAL_RUN_COOLDOWN_MS - 1);
    expect(
      PmAgentStateService.manualRunLimit([{ startedAt: last }], now),
    ).toBeNull();
  });
  it('stops at the daily cap until the next IST day', () => {
    const runs = Array.from({ length: PM_MANUAL_RUN_DAILY_CAP }, (_, i) => ({
      startedAt: new Date(now.getTime() - (i + 1) * 3 * 60 * 60 * 1000),
    }));
    const limit = PmAgentStateService.manualRunLimit(runs, now);
    expect(limit?.reason).toBe('daily_limit');
    expect(limit!.retryAt.getTime()).toBeGreaterThan(now.getTime());
  });
});

describe('PmAgentBudgetService unpriced models (US-61)', () => {
  it('counts a model the pricing table does not know at the conservative rate, not $0', async () => {
    const dataSource = {
      query: jest.fn().mockResolvedValue([
        {
          service: 'llm',
          provider: 'openai',
          model: 'totally-unknown-model-9',
          task: 'pm_agent',
          prompt: '1000000',
          completion: '1000000',
          total: '2000000',
          cached: '0',
          audio: '0',
          chars: '0',
        },
      ]),
    };
    const budget = new PmAgentBudgetService(dataSource as never);

    const spend = await budget.spentThisMonthUsd(
      new Date('2026-11-28T00:00:00Z'),
    );

    expect(spend.approximate).toBe(true);
    expect(spend.spentUsd).toBe(30); // $5 in + $25 out per million
  });
});

describe('PM Agent settings (US-54)', () => {
  it('ignores slackNotify: the setting was never read and is gone', () => {
    expect(
      PmAgentSettingsService.validate({ slackNotify: true } as never),
    ).toEqual({});
    expect(
      PmAgentSettingsService.toResponse({
        slackNotify: true,
        updatedAt: new Date(),
      } as never).slackNotify,
    ).toBe(false);
  });
});
