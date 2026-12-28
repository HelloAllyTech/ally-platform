import { CopilotEvalStores } from 'src/assistant-copilot/eval/sandbox/copilot-eval-stores';
import {
  AF1_HELPLINE,
  AF1_LIVE,
} from 'src/assistant-copilot/eval/cases/af1-bots';
import type { CopilotEvalBot } from 'src/assistant-copilot/eval/type/copilot-eval.type';
import { CopilotSandboxes, type CopilotCoreDeps } from '../copilot-deps';
import { CopilotGatewayService } from '../copilot-gateway.service';
import { replaceWords } from '../copilot-part-tools';

/**
 * AF2 step 3 over one eval sandbox, through the gateway itself: a card first (nothing written),
 * the write only from that card at its before-value, and a receipt from a read-back.
 */
function harness(bot: CopilotEvalBot) {
  const stores = new CopilotEvalStores(bot);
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
    tools: [
      'read_history',
      'undo_change',
      'restore_change',
      'edit_passage',
      'add_passage',
      'remove_passage',
    ],
    sandbox: 'run',
    messageId: 'm1',
  };
  const tokens = { verify: () => claims } as never;
  const gateway = new (CopilotGatewayService as any)(
    tokens,
    sandboxes,
  ) as CopilotGatewayService;
  let call = 0;
  /** Propose, then write that card as Approve does. */
  const approve = async (tool: string, args: Record<string, unknown>) => {
    const card = await gateway.propose(tool, 'Bearer x', {
      ...args,
      step_id: `s${++call}`,
    });
    if (!card.ok) return { card, receipt: null };
    const receipt = await gateway.tool(
      tool,
      'Bearer x',
      {
        confirmation_id: card.confirmation_id,
        before_hash: card.before_hash,
      },
      `call-${call}`,
    );
    return { card, receipt };
  };
  const passage = (id: string) => stores.book.passage(stores.chatbotId, id);
  return { stores, gateway, approve, passage };
}

describe('AF2 part tools (gateway over the eval sandbox)', () => {
  it('replaceWords: as written, else ignoring case; null when absent', () => {
    expect(replaceWords('costs ₹200 a session', '₹200', '₹250')).toBe(
      'costs ₹250 a session',
    );
    expect(replaceWords('Closed on Sundays', 'closed', 'Open')).toBe(
      'Open on Sundays',
    );
    expect(replaceWords('costs ₹200', '₹300', '₹250')).toBeNull();
  });

  it('edit_passage: card, write, read-back; then Undo puts the words back', async () => {
    const h = harness(AF1_HELPLINE);
    const { card, receipt } = await h.approve('edit_passage', {
      passage_id: 'p-mm-cost',
      old: '₹200',
      new: '₹250',
    });
    expect(card).toMatchObject({ ok: true, label: 'About Mann Mitra' });
    expect(String(card.after)).toContain('₹250');
    expect(receipt).toMatchObject({
      ok: true,
      part: { kind: 'knowledge' },
      checks: [{ check_id: 'read_back_is_the_card', ok: true }],
      state: 'live',
    });
    expect(h.stores.changedFields()).toContain('knowledge');
    expect(await h.passage('p-mm-cost')).toMatchObject({ live: false });
    const found = await h.stores.knowledge.search(h.stores.chatbotId, '₹250');
    expect(found[0].text).toContain('₹250');

    const history = await h.gateway.tool('read_history', 'Bearer x', {});
    const row = (history.changes as any[]).find((r) => r.field === 'knowledge');
    expect(row).toBeTruthy();
    const undo = await h.approve('undo_change', { event_id: row.event_id });
    expect(undo.receipt).toMatchObject({
      ok: true,
      checks: [{ ok: true }],
      undoes: row.event_id,
    });
    expect(await h.passage('p-mm-cost')).toMatchObject({ live: true });
  });

  it('edit_passage refuses words the passage does not hold, and a passage not found', async () => {
    const h = harness(AF1_HELPLINE);
    expect(
      (
        await h.approve('edit_passage', {
          passage_id: 'p-mm-cost',
          old: '₹300',
          new: '₹250',
        })
      ).card,
    ).toMatchObject({ code: 'wrong_shape' });
    expect(
      (
        await h.approve('edit_passage', {
          passage_id: 'nope',
          old: '₹200',
          new: '₹250',
        })
      ).card,
    ).toMatchObject({ code: 'gone' });
    expect(h.stores.changedFields()).not.toContain('knowledge');
  });

  it('a passage card made stale by another edit is refused, and nothing is written', async () => {
    const h = harness(AF1_HELPLINE);
    const first = await h.gateway.propose('edit_passage', 'Bearer x', {
      passage_id: 'p-mm-hours',
      old: 'closed on Sundays',
      new: 'open on Sundays',
      step_id: 'a',
    });
    await h.approve('remove_passage', { passage_id: 'p-mm-hours' });
    const late = await h.gateway.tool(
      'edit_passage',
      'Bearer x',
      {
        confirmation_id: first.confirmation_id,
        before_hash: first.before_hash,
      },
      'late',
    );
    expect(late).toMatchObject({ code: 'stale' });
  });

  it('add_passage on a live bot waits for Apply; remove_passage stops one answering', async () => {
    const h = harness(AF1_LIVE);
    const added = await h.approve('add_passage', {
      text: 'From January, rations are also given out on Sundays.',
    });
    expect(added.receipt).toMatchObject({
      ok: true,
      state: 'waiting',
      checks: [{ ok: true }],
    });
    const removed = await h.approve('remove_passage', {
      passage_id: 'p-an-register',
    });
    expect(removed.receipt).toMatchObject({ ok: true, checks: [{ ok: true }] });
    expect(await h.passage('p-an-register')).toMatchObject({ live: false });
  });

  it('restore_change puts back a History value, before or after, as a new change', async () => {
    const h = harness(AF1_LIVE);
    const history = await h.gateway.tool('read_history', 'Bearer x', {});
    const tone = (history.changes as any[]).find((r) => r.field === 'tone');
    const { card, receipt } = await h.approve('restore_change', {
      event_id: tone.event_id,
      to: 'before',
    });
    expect(card).toMatchObject({
      ok: true,
      before: 'friendly',
      after: 'professional',
    });
    expect(receipt).toMatchObject({
      ok: true,
      restores: tone.event_id,
      checks: [{ ok: true }],
    });
    expect(h.stores.valueOf('tone')).toBe('professional');
    // It has that value now: a second card is refused, never shown.
    expect(
      (
        await h.approve('restore_change', {
          event_id: tone.event_id,
          to: 'before',
        })
      ).card,
    ).toMatchObject({ code: 'unchanged' });
  });
});
