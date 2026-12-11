import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { SkillExperimentChallengerJobService } from '../skill-experiment-challenger-job.service';
import { DebriefFeedback } from '../../../debrief-feedback/entity/debrief-feedback.entity';
import { SkillExperiment } from '../../entity/skill-experiment.entity';
import { SkillExperimentVariant } from '../../entity/skill-experiment-variant.entity';
import { LlmCompletionService } from 'src/llm-agent/service/llm-completion.service';
import { PromptSharedService } from 'src/prompt/service/prompt-shared.service';
import { SkillExperimentStateService } from '../skill-experiment-state.service';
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

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        SkillExperimentChallengerJobService,
        {
          provide: getRepositoryToken(DebriefFeedback),
          useValue: feedbackRepo,
        },
        {
          provide: getRepositoryToken(SkillExperiment),
          useValue: experimentRepo,
        },
        {
          provide: getRepositoryToken(SkillExperimentVariant),
          useValue: variantRepo,
        },
        { provide: LlmCompletionService, useValue: llm },
        { provide: PromptSharedService, useValue: promptService },
        { provide: SkillExperimentStateService, useValue: state },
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
});
