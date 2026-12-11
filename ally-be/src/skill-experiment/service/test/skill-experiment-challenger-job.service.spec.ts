import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { SkillExperimentChallengerJobService } from '../skill-experiment-challenger-job.service';
import { DebriefFeedback } from '../../../debrief-feedback/entity/debrief-feedback.entity';
import { SkillExperiment } from '../../entity/skill-experiment.entity';
import { SkillExperimentVariant } from '../../entity/skill-experiment-variant.entity';
import { LlmCompletionService } from 'src/llm-agent/service/llm-completion.service';
import { PromptSharedService } from 'src/prompt/service/prompt-shared.service';
import { SkillExperimentStateService } from '../skill-experiment-state.service';
import { SkillExperimentRouterService } from '../skill-experiment-router.service';
import { DataSource } from 'typeorm';
import {
  SkillExperimentEventType,
  SkillExperimentStatus,
  SkillVariantStatus,
} from '../../../skill-experiment/enum/skill-experiment.enum';

const ORIGINAL = 'Write debrief notes for {{learnerName}} from {{transcript}}.';
const CHAMPION =
  'Write warm debrief notes for {{learnerName}} from {{transcript}}.';
const VALID =
  'Write warm, specific debrief notes for {{learnerName}} from {{transcript}}.';
const DROPS_PLACEHOLDER =
  'Write warm, specific debrief notes from {{transcript}}.';
const ADDS_PLACEHOLDER =
  'Write warm debrief notes for {{learnerName}} in {{language}} from {{transcript}}.';

function reply(revisedPrompt?: string) {
  return {
    text: JSON.stringify({
      ...(revisedPrompt === undefined ? {} : { revisedPrompt }),
      changeSummary: 'Changed something',
      hypothesis: 'Better',
    }),
    model: 'test-model',
  };
}

describe('SkillExperimentChallengerJobService', () => {
  let service: SkillExperimentChallengerJobService;
  let feedbackRepo: any;
  let experimentRepo: any;
  let variantRepo: any;
  let llm: any;
  let promptService: any;
  let state: any;
  let dataSource: any;
  let manager: any;
  let router: any;

  beforeEach(async () => {
    const feedbackQueryBuilder = {
      innerJoin: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      orderBy: jest.fn().mockReturnThis(),
      take: jest.fn().mockReturnThis(),
      getMany: jest.fn(),
    };
    feedbackRepo = {
      createQueryBuilder: jest.fn(() => feedbackQueryBuilder),
    };
    experimentRepo = {
      find: jest.fn(),
      // The swap re-reads the row under a lock. By default nothing moved it,
      // so it reads back as run() listed it.
      findOne: jest.fn(async ({ where }: any) => {
        const listed: any[] =
          (await experimentRepo.find.mock.results[0]?.value) ?? [];
        return listed.find((e) => e.id === where.id) ?? null;
      }),
      update: jest.fn(),
    };
    variantRepo = {
      findOneBy: jest.fn(),
      findOne: jest.fn(),
      create: jest.fn((x) => x),
      save: jest.fn((x) => ({ ...x, id: 'new-v' })),
      createQueryBuilder: jest.fn(() => ({
        select: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        getRawOne: jest.fn().mockResolvedValue({ max: 1 }),
      })),
    };
    llm = {
      complete: jest.fn().mockResolvedValue({
        text: JSON.stringify({
          revisedPrompt: 'Revised Prompt',
          changeSummary: 'Changed something',
          hypothesis: 'Better',
        }),
        model: 'test-model',
      }),
    };
    promptService = {
      getPromptByCode: jest.fn().mockResolvedValue('System Prompt'),
    };
    state = {
      retireVariant: jest.fn(),
      logEvent: jest.fn(),
    };
    // The transaction's manager hands out the full repositories; the ones
    // injected into the service below can only read. A write made outside
    // the transaction therefore throws instead of passing unnoticed.
    manager = {
      getRepository: jest.fn((entity: unknown) =>
        entity === SkillExperiment ? experimentRepo : variantRepo,
      ),
    };
    dataSource = {
      transaction: jest.fn(async (work: (m: any) => Promise<unknown>) =>
        work(manager),
      ),
    };
    router = { invalidate: jest.fn() };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        SkillExperimentChallengerJobService,
        {
          provide: getRepositoryToken(DebriefFeedback),
          useValue: feedbackRepo,
        },
        {
          provide: getRepositoryToken(SkillExperiment),
          useValue: { find: experimentRepo.find },
        },
        {
          provide: getRepositoryToken(SkillExperimentVariant),
          useValue: {
            findOneBy: variantRepo.findOneBy,
            findOne: variantRepo.findOne,
          },
        },
        { provide: LlmCompletionService, useValue: llm },
        { provide: PromptSharedService, useValue: promptService },
        { provide: SkillExperimentStateService, useValue: state },
        { provide: DataSource, useValue: dataSource },
        { provide: SkillExperimentRouterService, useValue: router },
      ],
    }).compile();

    service = module.get<SkillExperimentChallengerJobService>(
      SkillExperimentChallengerJobService,
    );
  });

  it('correctly fetches feedback and generates a new prompt', async () => {
    const experiment = {
      id: 'exp-1',
      promptCode: 'ally_ai_scenario_scenario_evaluation',
      status: SkillExperimentStatus.TESTING,
      championVariantId: 'v1',
      run: 1,
      rubric: [],
      variantsDrafted: 1,
      challengerTrafficPercent: 10,
    };
    experimentRepo.find.mockResolvedValue([experiment]);
    const mockFeedbacks = [
      { rating: 'positive', comment: 'Good', createdAt: new Date() },
      { rating: 'negative', comment: 'Bad', createdAt: new Date() },
    ];
    feedbackRepo.createQueryBuilder().getMany.mockResolvedValue(mockFeedbacks);
    variantRepo.findOneBy.mockResolvedValue({
      id: 'v1',
      content: 'Old content',
      label: 'V1',
    });
    variantRepo.findOne.mockResolvedValue({
      id: 'v-orig',
      content: 'Original content',
      isOriginal: true,
    });

    await service.run();

    expect(feedbackRepo.createQueryBuilder).toHaveBeenCalled();
    expect(llm.complete).toHaveBeenCalled();
    expect(variantRepo.save).toHaveBeenCalledWith(
      expect.objectContaining({
        content: 'Revised Prompt',
        status: SkillVariantStatus.CHALLENGER,
      }),
    );
    expect(experimentRepo.update).toHaveBeenCalledWith('exp-1', {
      challengerVariantId: 'new-v',
      variantsDrafted: 2,
    });
    // A draft that passes first time costs exactly one call.
    expect(llm.complete).toHaveBeenCalledTimes(1);
  });

  describe('when the generated draft fails validation', () => {
    const experiment = {
      id: 'exp-2',
      promptCode: 'ally_ai_scenario_scenario_evaluation',
      status: SkillExperimentStatus.TESTING,
      championVariantId: 'v1',
      challengerVariantId: 'v-current',
      run: 1,
      rubric: [],
      variantsDrafted: 3,
      challengerTrafficPercent: 10,
    };

    beforeEach(() => {
      experimentRepo.find.mockResolvedValue([experiment]);
      feedbackRepo
        .createQueryBuilder()
        .getMany.mockResolvedValue([
          { rating: 'negative', comment: 'Too vague', createdAt: new Date() },
        ]);
      variantRepo.findOneBy.mockResolvedValue({
        id: 'v1',
        content: CHAMPION,
        label: 'V1',
      });
      variantRepo.findOne.mockResolvedValue({
        id: 'v-orig',
        content: ORIGINAL,
        isOriginal: true,
      });
    });

    function expectNothingChanged() {
      expect(variantRepo.save).not.toHaveBeenCalled();
      expect(state.retireVariant).not.toHaveBeenCalled();
      expect(experimentRepo.update).not.toHaveBeenCalled();
      expect(state.logEvent).not.toHaveBeenCalledWith(
        expect.anything(),
        SkillExperimentEventType.VARIANT_LAUNCHED,
        expect.anything(),
        expect.anything(),
      );
    }

    function expectRejectedEvent(error: string) {
      expect(state.logEvent).toHaveBeenCalledTimes(1);
      expect(state.logEvent).toHaveBeenCalledWith(
        'exp-2',
        SkillExperimentEventType.VARIANT_REJECTED,
        expect.stringContaining(error),
        {
          metadata: expect.objectContaining({
            errors: expect.arrayContaining([expect.stringContaining(error)]),
            attempts: 2,
          }),
        },
      );
    }

    it('saves nothing and keeps the current challenger when the draft drops a placeholder', async () => {
      llm.complete.mockResolvedValue(reply(DROPS_PLACEHOLDER));

      await service.run();

      expect(llm.complete).toHaveBeenCalledTimes(2);
      expectNothingChanged();
      expectRejectedEvent('Dropped runtime placeholders: {{learnerName}}');
    });

    it('saves nothing and keeps the current challenger when the draft adds a placeholder', async () => {
      llm.complete.mockResolvedValue(reply(ADDS_PLACEHOLDER));

      await service.run();

      expect(llm.complete).toHaveBeenCalledTimes(2);
      expectNothingChanged();
      expectRejectedEvent(
        'Introduced placeholders the runtime never fills: {{language}}',
      );
    });

    it('saves nothing and keeps the current challenger when the reply has no revisedPrompt', async () => {
      llm.complete.mockResolvedValue(reply(undefined));

      await service.run();

      expect(llm.complete).toHaveBeenCalledTimes(2);
      expectNothingChanged();
      expectRejectedEvent('The reply had no "revisedPrompt" text.');
    });

    it('retries once with the errors and launches the corrected draft', async () => {
      llm.complete
        .mockResolvedValueOnce(reply(DROPS_PLACEHOLDER))
        .mockResolvedValueOnce(reply(VALID));

      await service.run();

      expect(llm.complete).toHaveBeenCalledTimes(2);
      const [first, second] = llm.complete.mock.calls.map(
        ([req]: [any]) => req,
      );
      // Same rendered system text both times; only the user turn changes.
      expect(second.system).toBe(first.system);
      expect(first.prompt).not.toContain('rejected');
      expect(second.prompt).toContain(
        'Dropped runtime placeholders: {{learnerName}}',
      );
      expect(first.usageMetadata).toMatchObject({ attempt: 1 });
      expect(second.usageMetadata).toMatchObject({ attempt: 2 });

      expect(state.retireVariant).toHaveBeenCalledWith(
        'v-current',
        expect.any(String),
        manager,
      );
      expect(variantRepo.save).toHaveBeenCalledTimes(1);
      expect(variantRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({
          content: VALID,
          status: SkillVariantStatus.CHALLENGER,
        }),
      );
      expect(state.logEvent).toHaveBeenCalledWith(
        'exp-2',
        SkillExperimentEventType.VARIANT_LAUNCHED,
        expect.any(String),
        expect.anything(),
      );
      expect(state.logEvent).not.toHaveBeenCalledWith(
        expect.anything(),
        SkillExperimentEventType.VARIANT_REJECTED,
        expect.anything(),
        expect.anything(),
      );
    });
  });

  describe('when one experiment throws', () => {
    const experimentFor = (id: string) => ({
      id,
      promptCode: 'ally_ai_scenario_scenario_evaluation',
      status: SkillExperimentStatus.TESTING,
      championVariantId: 'v1',
      challengerVariantId: `${id}-current`,
      run: 1,
      rubric: [],
      variantsDrafted: 1,
      challengerTrafficPercent: 10,
    });

    beforeEach(() => {
      experimentRepo.find.mockResolvedValue([
        experimentFor('exp-a'),
        experimentFor('exp-b'),
      ]);
      feedbackRepo
        .createQueryBuilder()
        .getMany.mockResolvedValue([
          { rating: 'negative', comment: 'Too vague', createdAt: new Date() },
        ]);
      variantRepo.findOneBy.mockResolvedValue({
        id: 'v1',
        content: CHAMPION,
        label: 'V1',
      });
      variantRepo.findOne.mockResolvedValue({
        id: 'v-orig',
        content: ORIGINAL,
        isOriginal: true,
      });
      // The first experiment's model call throws; the second's succeeds.
      llm.complete
        .mockReset()
        .mockRejectedValueOnce(new Error('Model provider unavailable'))
        .mockResolvedValueOnce(reply(VALID));
    });

    function expectOnlySecondExperimentChanged() {
      expect(variantRepo.save).toHaveBeenCalledTimes(1);
      expect(variantRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({ experimentId: 'exp-b', content: VALID }),
      );
      expect(state.retireVariant).toHaveBeenCalledTimes(1);
      expect(state.retireVariant).toHaveBeenCalledWith(
        'exp-b-current',
        expect.any(String),
        manager,
      );
      expect(experimentRepo.update).toHaveBeenCalledTimes(1);
      expect(experimentRepo.update).toHaveBeenCalledWith(
        'exp-b',
        expect.objectContaining({ challengerVariantId: 'new-v' }),
      );
      expect(state.logEvent).toHaveBeenCalledWith(
        'exp-b',
        SkillExperimentEventType.VARIANT_LAUNCHED,
        expect.any(String),
        expect.anything(),
      );
    }

    it('still processes the next experiment and saves no variant for the one that threw', async () => {
      await expect(service.run()).resolves.toBeUndefined();

      // A thrown call is not retried: one call each.
      expect(llm.complete).toHaveBeenCalledTimes(2);
      expect(llm.complete.mock.calls[0][0].usageMetadata).toMatchObject({
        experimentId: 'exp-a',
      });
      expect(llm.complete.mock.calls[1][0].usageMetadata).toMatchObject({
        experimentId: 'exp-b',
      });
      expectOnlySecondExperimentChanged();
    });

    it('records the error in the failed experiment’s history', async () => {
      await service.run();

      expect(state.logEvent).toHaveBeenCalledWith(
        'exp-a',
        SkillExperimentEventType.ERROR,
        expect.stringContaining('Model provider unavailable'),
        {
          metadata: {
            job: 'challenger',
            error: 'Model provider unavailable',
          },
        },
      );
      expect(state.logEvent).not.toHaveBeenCalledWith(
        'exp-a',
        SkillExperimentEventType.VARIANT_LAUNCHED,
        expect.anything(),
        expect.anything(),
      );
      // lastError belongs to the engine's tick, which clears it minutes later.
      expect(experimentRepo.update).not.toHaveBeenCalledWith(
        'exp-a',
        expect.anything(),
      );
    });

    it('still processes the next experiment when the error cannot be recorded', async () => {
      state.logEvent.mockImplementation(
        async (_id: string, type: SkillExperimentEventType) => {
          if (type === SkillExperimentEventType.ERROR) {
            throw new Error('events table unavailable');
          }
        },
      );

      await expect(service.run()).resolves.toBeUndefined();

      expectOnlySecondExperimentChanged();
    });
  });

  describe('swapping in the new challenger', () => {
    const experiment = {
      id: 'exp-3',
      promptCode: 'ally_ai_scenario_scenario_evaluation',
      status: SkillExperimentStatus.TESTING,
      championVariantId: 'v1',
      challengerVariantId: 'v-current',
      run: 2,
      rubric: [],
      variantsDrafted: 4,
      challengerTrafficPercent: 20,
    };

    beforeEach(() => {
      experimentRepo.find.mockResolvedValue([experiment]);
      feedbackRepo
        .createQueryBuilder()
        .getMany.mockResolvedValue([
          { rating: 'negative', comment: 'Too vague', createdAt: new Date() },
        ]);
      variantRepo.findOneBy.mockResolvedValue({
        id: 'v1',
        content: CHAMPION,
        label: 'V1',
      });
      variantRepo.findOne.mockResolvedValue({
        id: 'v-orig',
        content: ORIGINAL,
        isOriginal: true,
      });
      llm.complete.mockResolvedValue(reply(VALID));
    });

    function expectNothingWritten() {
      expect(state.retireVariant).not.toHaveBeenCalled();
      expect(variantRepo.save).not.toHaveBeenCalled();
      expect(experimentRepo.update).not.toHaveBeenCalled();
      expect(router.invalidate).not.toHaveBeenCalled();
      expect(state.logEvent).not.toHaveBeenCalledWith(
        expect.anything(),
        SkillExperimentEventType.VARIANT_LAUNCHED,
        expect.anything(),
        expect.anything(),
      );
    }

    it('retires, saves and repoints in one transaction under a row lock, then announces it', async () => {
      await service.run();

      expect(dataSource.transaction).toHaveBeenCalledTimes(1);
      expect(experimentRepo.findOne).toHaveBeenCalledWith({
        where: { id: 'exp-3' },
        lock: { mode: 'pessimistic_write' },
      });
      expect(state.retireVariant).toHaveBeenCalledWith(
        'v-current',
        'Replaced by a new challenger generated from user feedback.',
        manager,
      );
      expect(variantRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({
          experimentId: 'exp-3',
          run: 2,
          content: VALID,
          parentVariantId: 'v1',
          status: SkillVariantStatus.CHALLENGER,
        }),
      );
      expect(experimentRepo.update).toHaveBeenCalledWith('exp-3', {
        challengerVariantId: 'new-v',
        variantsDrafted: 5,
      });
      expect(state.logEvent).toHaveBeenCalledWith(
        'exp-3',
        SkillExperimentEventType.VARIANT_LAUNCHED,
        'V2-FB (from feedback) is live for 20% of traffic.',
        { variantId: 'new-v', metadata: { parent: 'V1' } },
      );
      expect(router.invalidate).toHaveBeenCalledTimes(1);
    });

    it('fails the whole transaction when the save throws, so the retire rolls back', async () => {
      variantRepo.save.mockRejectedValueOnce(new Error('insert failed'));

      await expect(service.run()).resolves.toBeUndefined();

      // The retire ran on the transaction's manager, and the transaction
      // itself rejected, so Postgres undoes the retire.
      expect(state.retireVariant).toHaveBeenCalledWith(
        'v-current',
        expect.any(String),
        manager,
      );
      await expect(
        dataSource.transaction.mock.results[0].value,
      ).rejects.toThrow('insert failed');
      expect(experimentRepo.update).not.toHaveBeenCalled();
      expect(router.invalidate).not.toHaveBeenCalled();
      expect(state.logEvent).not.toHaveBeenCalledWith(
        expect.anything(),
        SkillExperimentEventType.VARIANT_LAUNCHED,
        expect.anything(),
        expect.anything(),
      );
      expect(state.logEvent).toHaveBeenCalledWith(
        'exp-3',
        SkillExperimentEventType.ERROR,
        expect.stringContaining('insert failed'),
        expect.anything(),
      );
    });

    it('uses the challenger and counts read under the lock, not the stale ones', async () => {
      experimentRepo.findOne.mockResolvedValueOnce({
        ...experiment,
        challengerVariantId: 'v-engine',
        variantsDrafted: 6,
      });

      await service.run();

      expect(state.retireVariant).toHaveBeenCalledTimes(1);
      expect(state.retireVariant).toHaveBeenCalledWith(
        'v-engine',
        expect.any(String),
        manager,
      );
      expect(experimentRepo.update).toHaveBeenCalledWith('exp-3', {
        challengerVariantId: 'new-v',
        variantsDrafted: 7,
      });
    });

    it.each([
      [
        'the engine promoted the challenger',
        { championVariantId: 'v-current', challengerVariantId: null },
        'the best version changed',
      ],
      [
        'the experiment was paused',
        { status: SkillExperimentStatus.PAUSED },
        'the experiment was paused',
      ],
      [
        'the experiment was switched off',
        { status: SkillExperimentStatus.OFF },
        'the experiment was switched off',
      ],
      [
        'a new run started',
        { run: 3, status: SkillExperimentStatus.BASELINE },
        'a new run started',
      ],
    ])(
      'discards the draft when %s during the model call',
      async (_case, change, reason) => {
        experimentRepo.findOne.mockResolvedValueOnce({
          ...experiment,
          ...change,
        });

        await service.run();

        expect(llm.complete).toHaveBeenCalledTimes(1);
        expectNothingWritten();
        expect(state.logEvent).toHaveBeenCalledTimes(1);
        expect(state.logEvent).toHaveBeenCalledWith(
          'exp-3',
          SkillExperimentEventType.VARIANT_REJECTED,
          expect.stringContaining(reason),
          { metadata: { reason: 'experiment_changed', detail: reason } },
        );
      },
    );

    it('discards the draft without an event when the experiment was deleted', async () => {
      experimentRepo.findOne.mockResolvedValueOnce(null);

      await service.run();

      expectNothingWritten();
      expect(state.logEvent).not.toHaveBeenCalled();
    });
  });
});
