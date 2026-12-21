import { LlmTask } from 'src/learn/enum/llm-task.enum';
import { LlmCompletionService } from 'src/llm-agent/service/llm-completion.service';
import { PromptSharedService } from 'src/prompt/service/prompt-shared.service';
import { RoleplayLabBuildService } from '../roleplay-lab-build.service';
import {
  RoleplayLabSuggestionsService,
  parseReplies,
  transcript,
} from '../roleplay-lab-suggestions.service';

const waiting = {
  busy: false,
  turns: [
    { id: 'm1', role: 'user', text: 'Anjali, a teacher who cannot sleep' },
    { id: 'm2', role: 'assistant', text: 'Does this approach sound good?' },
  ],
};

function setup(build: Record<string, unknown>, answer = '') {
  const builds = { read: jest.fn(async () => build) };
  const prompts = {
    getPromptByCode: jest.fn(async () => '{{conversation}}\n---\n{{last}}'),
  };
  const llm = {
    complete: jest.fn<Promise<{ text: string }>, [Record<string, unknown>]>(
      async () => ({ text: answer }),
    ),
  };
  const service = new RoleplayLabSuggestionsService(
    builds as unknown as RoleplayLabBuildService,
    prompts as unknown as PromptSharedService,
    llm as unknown as LlmCompletionService,
  );
  return { service, llm };
}

describe('RoleplayLabSuggestionsService', () => {
  it('suggests replies to the message the builder is waiting on', async () => {
    const { service, llm } = setup(
      waiting,
      '{"replies": ["Yes, go ahead.", "Use Meera instead.", "Yes, go ahead."]}',
    );
    await expect(service.forBuild('b1')).resolves.toEqual({
      turn: 'm2',
      replies: ['Yes, go ahead.', 'Use Meera instead.'],
    });
    const request = llm.complete.mock.calls[0][0] as { system: string };
    expect(request).toMatchObject({
      taskId: 'roleplay-lab-reply-suggestions',
      task: LlmTask.ROLEPLAY_LAB_REPLY_SUGGESTIONS,
      jsonMode: true,
    });
    expect(request.system).toContain(
      'Trainer: Anjali, a teacher who cannot sleep',
    );
    expect(request.system).toContain('Does this approach sound good?');
  });

  it('asks the model once per builder message', async () => {
    const { service, llm } = setup(waiting, '{"replies": ["Yes, go ahead."]}');
    await service.forBuild('b1');
    await service.forBuild('b1');
    expect(llm.complete).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['the builder is working', { ...waiting, busy: true }],
    ['the builder is offline', { ...waiting, offline: true }],
    [
      'the trainer spoke last',
      { busy: false, turns: [{ id: 'm1', role: 'user', text: 'Hi' }] },
    ],
    ['nothing has been said', { busy: false, turns: [] }],
  ])('suggests nothing while %s', async (_, build) => {
    const { service, llm } = setup(build as Record<string, unknown>);
    await expect(service.forBuild('b1')).resolves.toEqual({
      turn: null,
      replies: [],
    });
    expect(llm.complete).not.toHaveBeenCalled();
  });

  it('gives no replies when the model fails, and tries again next time', async () => {
    const { service, llm } = setup(waiting);
    llm.complete.mockRejectedValueOnce(new Error('timeout'));
    await expect(service.forBuild('b1')).resolves.toEqual({
      turn: 'm2',
      replies: [],
    });
    await new Promise((resolve) => setImmediate(resolve));
    llm.complete.mockResolvedValueOnce({ text: '{"replies": ["Go ahead."]}' });
    await expect(service.forBuild('b1')).resolves.toEqual({
      turn: 'm2',
      replies: ['Go ahead.'],
    });
  });

  it('keeps replies short and drops what is not a reply', () => {
    expect(parseReplies('not json')).toEqual([]);
    expect(
      parseReplies(JSON.stringify({ replies: [1, ' ok ', 'x'.repeat(201)] })),
    ).toEqual(['ok']);
    expect(
      transcript([
        { role: 'assistant', text: 'Hello' },
        { role: 'user', text: '  ' },
      ]),
    ).toBe('Builder: Hello');
  });
});
