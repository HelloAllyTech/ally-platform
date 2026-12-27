import { CopilotEvalStores } from 'src/assistant-copilot/eval/sandbox/copilot-eval-stores';
import { AF1_LIVE } from 'src/assistant-copilot/eval/cases/af1-bots';
import { CopilotSandboxes, type CopilotCoreDeps } from '../copilot-deps';
import { CopilotGatewayService } from '../copilot-gateway.service';

/**
 * S-199: in the setup interview, answering a step with the value it already has ("English" for
 * Language) changes nothing, so no card is shown; it must still count as that step's answer, or
 * the step is asked again and again.
 */
function harness() {
  const stores = new CopilotEvalStores(AF1_LIVE);
  const noteFieldChanged = jest.fn().mockResolvedValue(undefined);
  const deps = {
    access: stores.access,
    sessions: stores.sessions,
    messages: stores.messages,
    registry: stores.registry,
    changes: stores.changes,
    interview: { noteFieldChanged },
    permission: stores.permission,
    readiness: stores.readiness,
    usage: stores.usage,
    memory: null,
    knowledge: stores.knowledge,
    book: stores.book,
  } as unknown as CopilotCoreDeps;
  const sandboxes = new CopilotSandboxes();
  sandboxes.enter('run', deps);
  const claims = {
    kind: 'copilot_run',
    userId: stores.userId,
    chatbotId: stores.chatbotId,
    threadId: 'thread',
    runId: 'r1',
    tools: ['set_field'],
    sandbox: 'run',
    messageId: 'm1',
  };
  const tokens = { verify: () => claims } as never;
  const gateway = new (CopilotGatewayService as any)(
    tokens,
    sandboxes,
  ) as CopilotGatewayService;
  return { stores, gateway, noteFieldChanged };
}

describe('Interview step answered with the value it has (S-199)', () => {
  it('is refused as unchanged and still counts as the step answered', async () => {
    const h = harness();
    const card = await h.gateway.propose('set_field', 'Bearer x', {
      field: 'languages',
      value: ['en', 'hi', 'mr'],
      step_id: 's1',
    });
    expect(card).toMatchObject({ code: 'unchanged' });
    expect(h.noteFieldChanged).toHaveBeenCalledWith(
      h.stores.chatbotId,
      h.stores.userId,
      'languages',
    );
  });

  it('a real change still waits for its card: nothing is counted at propose', async () => {
    const h = harness();
    const card = await h.gateway.propose('set_field', 'Bearer x', {
      field: 'tone',
      value: 'warm',
      step_id: 's1',
    });
    expect(card).not.toMatchObject({ code: 'unchanged' });
    expect(h.noteFieldChanged).not.toHaveBeenCalled();
  });
});
