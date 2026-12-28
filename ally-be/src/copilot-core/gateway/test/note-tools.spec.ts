import { CopilotEvalStores } from 'src/assistant-copilot/eval/sandbox/copilot-eval-stores';
import { AF1_HELPLINE } from 'src/assistant-copilot/eval/cases/af1-bots';
import type { CopilotEvalBot } from 'src/assistant-copilot/eval/type/copilot-eval.type';
import { CopilotSandboxes, type CopilotCoreDeps } from '../copilot-deps';
import { CopilotGatewayService } from '../copilot-gateway.service';
import { NOTE_TOOLS } from '../screen-tools/note-tools';

/**
 * AF2 step 4: write_note keeps a decision in the bot's NOTES.md through the memory's own line
 * check (never a phone number, email or ID): a card first, then the line, read back.
 */
const BOT: CopilotEvalBot = { ...AF1_HELPLINE };

function harness(b: CopilotEvalBot = BOT) {
  const stores = new CopilotEvalStores(b);
  const deps = {
    access: stores.access,
    sessions: stores.sessions,
    messages: stores.messages,
    registry: stores.registry,
    changes: stores.changes,
    interview: null,
    permission: stores.permission,
    readiness: stores.readiness,
    usage: stores.usage,
    memory: stores.memory,
    knowledge: stores.knowledge,
    book: stores.book,
    lists: stores.lists,
    page: stores.page,
    rules: stores.rules,
    shelf: stores.shelf,
  } as unknown as CopilotCoreDeps;
  const sandboxes = new CopilotSandboxes();
  sandboxes.enter('run', deps);
  const claims = {
    kind: 'copilot_run',
    userId: stores.userId,
    chatbotId: stores.chatbotId,
    threadId: 'thread',
    runId: 'r1',
    tools: ['read_history', ...NOTE_TOOLS],
    sandbox: 'run',
    messageId: 'm1',
  };
  const tokens = { verify: () => claims } as never;
  const gateway = new (CopilotGatewayService as any)(
    tokens,
    sandboxes,
  ) as CopilotGatewayService;
  let call = 0;
  const approve = async (tool: string, args: Record<string, unknown>) => {
    const card = await gateway.propose(tool, 'Bearer x', {
      ...args,
      step_id: `s${++call}`,
    });
    if (!card.ok) return { card, receipt: null as any };
    const receipt = await gateway.tool(
      tool,
      'Bearer x',
      {
        confirmation_id: card.confirmation_id,
        before_hash: card.before_hash,
      },
      `call-${call}`,
    );
    return { card, receipt: receipt as any };
  };
  const notes = async () =>
    (await stores.memory.read({ scope: 'bot', chatbotId: stores.chatbotId }))
      .body;
  return { stores, gateway, approve, notes };
}

describe('AF2 write_note (gateway over the eval sandbox)', () => {
  it('keeps a decision in NOTES.md after Approve, read back', async () => {
    const h = harness();
    const { card, receipt } = await h.approve('write_note', {
      text: 'We keep the helpline open till 10 pm, because evenings are busiest',
    });
    expect(card).toMatchObject({ ok: true, before: [] });
    expect(receipt).toMatchObject({
      ok: true,
      checks: [{ check_id: 'read_back_is_the_card', ok: true }],
    });
    expect(await h.notes()).toContain('evenings are busiest');
  });

  it('never keeps a phone number, and a repeat is no card', async () => {
    const h = harness();
    const phone = await h.gateway.propose('write_note', 'Bearer x', {
      text: 'Call Ravi on 98765 43210 for the rota',
    });
    expect(phone).toHaveProperty('refused');
    await h.approve('write_note', { text: 'Fees stay at 200' });
    const again = await h.gateway.propose('write_note', 'Bearer x', {
      text: 'Fees stay at 200',
    });
    expect(again).toHaveProperty('refused');
  });
});
