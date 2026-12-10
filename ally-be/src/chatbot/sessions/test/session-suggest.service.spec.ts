import { LlmTask } from '../../../learn/enum/llm-task.enum';
import { SESSION_LIBRARY_SUGGEST } from '../../../prompt/contracts';
import { libraryOf } from '../session-library';
import {
  SessionSuggestService,
  SUGGEST_TIMEOUT_MS,
} from '../session-suggest.service';
import { sampleScript } from './session-fixtures';

const LIBRARY = libraryOf({
  session: sampleScript(),
  sessionLibrary: {
    sessions: [
      { title: 'Feeling hopeful' },
      {
        title: 'Sleeping better',
        description: 'Small steps for a better night',
        script: sampleScript({ key: 'sleep', title: 'Sleeping better' }),
      },
      {
        title: 'Worrying less',
        script: sampleScript({ key: 'worry', title: 'Worrying less' }),
      },
    ],
  },
});
const META = { chatbotId: 'bot-1', conversationId: 'conv-1' };

function build(
  complete: jest.Mock,
  template: string | null = 'Pick: {{message}} {{sessions}}',
) {
  const prompts = { getPromptByCode: jest.fn().mockResolvedValue(template) };
  const llm = { complete };
  return {
    service: new SessionSuggestService(prompts as never, llm as never),
    prompts,
    llm,
  };
}

describe('SessionSuggestService (Good Bots phase 5, Session library)', () => {
  afterEach(() => jest.useRealTimers());

  it('asks the fast model once, as the bot’s usage, and keeps only sessions in the library', async () => {
    const complete = jest.fn().mockResolvedValue({
      text: '{"sessions":["sleep","made-up","sleep"]}',
    });
    const { service, prompts } = build(complete);
    const picks = await service.suggest('I can’t sleep', LIBRARY, META);
    expect(picks?.map((s) => s.id)).toEqual(['sleep']);
    expect(prompts.getPromptByCode).toHaveBeenCalledWith(
      SESSION_LIBRARY_SUGGEST.code,
    );
    expect(complete).toHaveBeenCalledTimes(1);
    const call = complete.mock.calls[0][0];
    expect(call).toMatchObject({
      taskId: 'session-library-suggest',
      task: LlmTask.SESSION_LIBRARY_SUGGEST,
      promptCode: 'session_library_suggest',
      jsonMode: true,
      usageMetadata: { chatbotId: 'bot-1', conversationId: 'conv-1' },
    });
    expect(call.system).toContain('I can’t sleep');
    expect(call.system).toContain(
      'sleep: Sleeping better — Small steps for a better night',
    );
  });

  it('is null when the call fails, so nothing is shown', async () => {
    const { service } = build(jest.fn().mockRejectedValue(new Error('down')));
    expect(await service.suggest('I can’t sleep', LIBRARY, META)).toBeNull();
  });

  it(`is null after ${SUGGEST_TIMEOUT_MS / 1000} seconds`, async () => {
    jest.useFakeTimers();
    const { service } = build(jest.fn(() => new Promise(() => undefined)));
    const pending = service.suggest('I can’t sleep', LIBRARY, META);
    await jest.advanceTimersByTimeAsync(SUGGEST_TIMEOUT_MS);
    expect(await pending).toBeNull();
  });

  it('asks nothing without a prompt, a message or more than one session', async () => {
    const complete = jest.fn();
    expect(
      await build(complete, null).service.suggest('hi', LIBRARY, META),
    ).toBeNull();
    expect(
      await build(complete).service.suggest('  ', LIBRARY, META),
    ).toBeNull();
    expect(
      await build(complete).service.suggest('hi', LIBRARY.slice(0, 1), META),
    ).toBeNull();
    expect(
      await new SessionSuggestService().suggest('hi', LIBRARY, META),
    ).toBeNull();
    expect(complete).not.toHaveBeenCalled();
  });
});
