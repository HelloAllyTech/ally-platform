import { BadRequestException } from '@nestjs/common';
import { BUILDER_MODEL_ALLOWLIST } from '../openrouter-model';
import {
  cannotRunJob,
  choosableJobIds,
  JOB_NEEDS,
  MODEL_JOB_FIT,
  untestedPairs,
} from '../model-job-fit.constants';
import { resolveTicketParts } from '../recipe/recipe-resolve';
import { RecipeViewService } from '../recipe/recipe-view.service';

/**
 * FX20 B2 guard (T20-1, M12-2): no model is offered, staged or routed for a job it failed.
 */
describe('FX20 B2: a model only for the jobs it can run', () => {
  it('every builder-choosable job declares what it needs', () => {
    expect(choosableJobIds().filter((id) => !JOB_NEEDS[id])).toEqual([]);
  });

  it('every recorded fit is for an allowlisted model and a real choosable job, with evidence', () => {
    const jobs = new Set(choosableJobIds());
    for (const [model, fits] of Object.entries(MODEL_JOB_FIT)) {
      expect(BUILDER_MODEL_ALLOWLIST).toContain(model);
      for (const [job, fit] of Object.entries(fits)) {
        expect(jobs.has(job)).toBe(true);
        if (fit.status !== 'untested')
          expect(fit.evidence.length).toBeGreaterThan(10);
      }
    }
  });

  it('Claude Haiku can’t run the agent step (T20-1)', () => {
    expect(
      cannotRunJob('anthropic/claude-haiku-5.5', 'whatsapp-agent-step'),
    ).toBe('large_tool_schema');
    expect(
      cannotRunJob('openai/gpt-5.4-mini', 'whatsapp-agent-step'),
    ).toBeNull();
  });

  it('a recipe part on a model that failed its job never reaches the ticket', () => {
    const parts = resolveTicketParts({
      recipe: {
        parts: {
          knowledge: { model: 'anthropic/claude-haiku-5.5' },
          memory: { model: 'anthropic/claude-haiku-5.5' },
        },
      } as never,
      routedJobs: [
        'whatsapp-agent-step',
        'chatbot-memory-check',
        'chatbot-conversation-summary',
      ],
      usable: () => true,
    });
    expect(parts.knowledge).toBeUndefined();
    expect(parts.memory).toBeDefined();
  });

  it('staging refuses it with the reason; Apply drops it', () => {
    const input = {
      parts: { knowledge: { model: 'anthropic/claude-haiku-5.5' } },
    };
    expect(() => RecipeViewService.builderValue(input)).toThrow(
      BadRequestException,
    );
    try {
      RecipeViewService.builderValue(input);
    } catch (e) {
      expect((e as BadRequestException).getResponse()).toMatchObject({
        errorCode: 'model_cant_run_part',
      });
    }
    expect(
      RecipeViewService.builderValue(input, undefined, true).parts.knowledge,
    ).toBeUndefined();
  });

  it('lists the untested pairs (the gap the bench closes; see FX20-DESIGN-QUESTIONS B2)', () => {
    const gaps = untestedPairs();
    expect(gaps.length).toBeGreaterThan(0);
    expect(gaps).not.toContain(
      'anthropic/claude-haiku-5.5 × whatsapp-agent-step',
    );
  });
});
