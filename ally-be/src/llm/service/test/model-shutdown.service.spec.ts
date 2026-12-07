import { LoggerService } from '../../../logger/logger.service';
import { AiTaskModelSource } from '../../dto/ai-task.dto';
import { ModelShutdownService } from '../model-shutdown.service';

describe('ModelShutdownService (CM1)', () => {
  const NOW = new Date('2026-12-15T00:00:00Z');
  let fetchMock: jest.Mock;

  beforeEach(() => {
    jest.spyOn(LoggerService, 'getInstance').mockReturnValue({
      info: jest.fn(),
      warn: jest.fn(),
      error: jest.fn(),
    } as never);
    fetchMock = jest.fn();
    global.fetch = fetchMock as never;
  });

  function build(rows: { prompts?: unknown[]; configs?: unknown[] } = {}) {
    const emit = jest.fn();
    const query = jest
      .fn()
      .mockResolvedValueOnce(rows.prompts ?? [])
      .mockResolvedValueOnce(rows.configs ?? []);
    const service = new ModelShutdownService(
      { openai: { apiKey: 'k' } } as never,
      {
        getTasks: jest.fn().mockResolvedValue([
          {
            id: 'chat-translate',
            modelSource: AiTaskModelSource.DEPLOYMENT,
            effectiveModel: 'gpt-4o-mini',
          },
          // ally-ai's row: ally-be can't see its env, so it's not judged here.
          {
            id: 'whatsapp-crisis-classify',
            modelSource: AiTaskModelSource.DOCUMENTED,
            effectiveModel: 'gpt-4o-mini',
          },
        ]),
      } as never,
      { emit } as never,
      { query } as never,
    );
    return { service, emit };
  }

  function listed(data: unknown[]) {
    fetchMock.mockResolvedValue({ ok: true, json: async () => ({ data }) });
  }

  it('alerts once for a model shutting down within 30 days, naming where it is used', async () => {
    listed([{ id: 'gpt-4o-mini', shutdown_date: '2027-01-14' }]);
    const { service, emit } = build({
      prompts: [
        { code: 'ally_ai_knowledge_crisis_classify', model: 'gpt-4o-mini' },
      ],
    });

    const found = await service.check(NOW);

    expect(found).toHaveLength(1);
    expect(found[0].where).toEqual([
      'task chat-translate',
      'prompt ally_ai_knowledge_crisis_classify',
    ]);
    expect(emit).toHaveBeenCalledTimes(1);
    expect(emit.mock.calls[0][1]).toMatchObject({
      type: 'Model shutting down',
    });
    expect(emit.mock.calls[0][1].message).toContain(
      'gpt-4o-mini shuts down on 2027-01-14',
    );
  });

  it('does not repeat the same alert within 20 hours', async () => {
    listed([{ id: 'gpt-4o-mini', shutdown_date: '2027-01-14' }]);
    const { service, emit } = build();
    await service.check(NOW);
    await service.check(new Date(NOW.getTime() + 60_000));
    expect(emit).toHaveBeenCalledTimes(1);
  });

  it('alerts when the check itself cannot run', async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 401 });
    const { service, emit } = build();
    expect(await service.check(NOW)).toEqual([]);
    expect(emit.mock.calls[0][1]).toMatchObject({
      type: 'Model shutdown check failed',
    });
  });

  it('is quiet when every configured model is current', async () => {
    listed([{ id: 'gpt-4o-mini', shutdown_date: null }]);
    const { service, emit } = build();
    expect(await service.check(NOW)).toEqual([]);
    expect(emit).not.toHaveBeenCalled();
  });
});
