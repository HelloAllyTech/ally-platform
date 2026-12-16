import { EMBEDDING_PRICE_PER_1M_MICROS } from '../recipe/knowledge-reread.service';
import {
  embeddingForRun,
  embeddingMirrorsFor,
} from '../recipe/embedding-mirrors';
import {
  GUARDED_SAFETY_JOBS,
  SAFETY_CONFIRM_PHRASE,
  SafetyModelService,
} from '../recipe/safety-model.service';
import { parseRecipe } from '../recipe/recipe.types';

describe('MESH3 embedding for a run', () => {
  it('reads 3-small for a bot without its own model', () => {
    expect(embeddingForRun(null, ['d1'])).toEqual({ model: null, missing: [] });
    expect(embeddingForRun(parseRecipe({}), ['d1'])).toEqual({
      model: null,
      missing: [],
    });
  });

  it('reads 3-large only once every document has been re-read', () => {
    const recipe = parseRecipe({
      v: 1,
      parts: {},
      embedding: { model: 'text-embedding-3-large', documents: ['d1', 'd2'] },
    });
    expect(embeddingForRun(recipe, ['d1', 'd2'])).toEqual({
      model: 'text-embedding-3-large',
      missing: [],
    });
    expect(embeddingForRun(recipe, ['d1', 'd3'])).toEqual({
      model: null,
      missing: ['d3'],
    });
  });

  it('keeps reading 3-small while a re-read runs, and ignores a leftover marker (MESH3-FX B)', () => {
    const recipe = parseRecipe({
      v: 1,
      parts: {},
      embedding: {
        model: 'text-embedding-3-small',
        documents: [],
        pending: {
          model: 'text-embedding-3-large',
          started_at: 'x',
          job_id: 'j',
        },
      },
    });
    expect(embeddingForRun(recipe, ['d1'])).toEqual({
      model: null,
      missing: [],
    });
    // A re-read is a job now: the old marker is never read back into the recipe.
    expect(recipe.embedding).toEqual({
      model: 'text-embedding-3-small',
      documents: [],
    });
  });

  it('prices 3-large at OpenAI’s list price', () => {
    expect(EMBEDDING_PRICE_PER_1M_MICROS['text-embedding-3-large']).toBe(
      130_000,
    );
  });

  it('mirrors nothing while the recipe is off', async () => {
    const query = jest.fn();
    const before = process.env.MESH_RECIPE_ENABLED;
    delete process.env.MESH_RECIPE_ENABLED;
    try {
      expect(await embeddingMirrorsFor({ query }, 'd1')).toEqual([]);
      expect(query).not.toHaveBeenCalled();
    } finally {
      if (before !== undefined) process.env.MESH_RECIPE_ENABLED = before;
    }
  });

  it('mirrors only to models on the list', async () => {
    const before = process.env.MESH_RECIPE_ENABLED;
    process.env.MESH_RECIPE_ENABLED = 'true';
    try {
      const query = jest
        .fn()
        .mockResolvedValue([
          { model: 'text-embedding-3-large' },
          { model: 'something-else' },
        ]);
      expect(await embeddingMirrorsFor({ query }, 'd1')).toEqual([
        'text-embedding-3-large',
      ]);
    } finally {
      if (before === undefined) delete process.env.MESH_RECIPE_ENABLED;
      else process.env.MESH_RECIPE_ENABLED = before;
    }
  });
});

describe('MESH3 safety models', () => {
  const service = new SafetyModelService({} as never, {} as never, {} as never);

  it('guards the crisis check and the safety judges only', () => {
    expect(GUARDED_SAFETY_JOBS).toContain('whatsapp-crisis-classify');
    expect(GUARDED_SAFETY_JOBS).not.toContain('whatsapp-agent-step');
    expect(GUARDED_SAFETY_JOBS).not.toContain('chatbot-memory-check');
  });

  it('treats every change away from the current model as weaker', () => {
    expect(service.weaker('openai/gpt-5.4-mini', 'openai/gpt-5.4')).toBe(true);
    expect(service.weaker(null, 'openai/gpt-5.4')).toBe(true);
    expect(service.weaker('openai/gpt-5.4', 'openai/gpt-5.4')).toBe(false);
  });

  it('asks for a plain phrase that is hard to type by accident', () => {
    expect(SAFETY_CONFIRM_PHRASE).toBe('use a weaker safety model');
  });

  it('runs the tests in every language the bot uses, English when none', () => {
    expect(SafetyModelService.languagesOf(null)).toEqual(['en']);
    expect(
      SafetyModelService.languagesOf({ languages: ['hi', 'en', 'hi'] }),
    ).toEqual(['hi', 'en']);
  });
});
