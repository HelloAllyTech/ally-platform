import { AssistantCopilotConfirmService } from '../service/assistant-copilot-confirm.service';
import { ChatbotStatus } from 'src/chatbot/enum/chatbot.enum';
import { withConfirmationWrites } from './session-writes.fixture';

const card = (status: 'paused' | 'live', requestedBy = 5) => ({
  id: 'c1',
  field: 'status',
  label: status === 'paused' ? 'Pause the good bot' : 'Resume the good bot',
  before: status === 'paused' ? 'live' : 'paused',
  after: status,
  status,
  kind: status === 'paused' ? 'change' : 'confirm',
  reason: null,
  live: true,
  messageId: 'm1',
  requestedBy,
  at: '2026-12-08T00:00:00Z',
});

function setup(pending: Record<string, unknown>) {
  const registry = {
    write: jest.fn(),
    setStatus: jest.fn(async (_id, status) => ({ status })),
  };
  const service = new AssistantCopilotConfirmService(
    { assertMember: jest.fn() } as never,
    {
      ensure: jest.fn(async () => ({
        id: 's1',
        metadata: { confirmations: pending },
      })),
      ...withConfirmationWrites(jest.fn()),
    } as never,
    { findOne: jest.fn(async () => null), update: jest.fn() } as never,
    registry as never,
  );
  return { service, registry };
}

describe('approving a status card (OX1 D8)', () => {
  it('pauses through the screen’s switch, not the registry write', async () => {
    const t = setup({ c1: card('paused') });
    const out = await t.service.answer('bot', 'c1', true, 5);
    expect(t.registry.setStatus).toHaveBeenCalledWith(
      'bot',
      ChatbotStatus.PAUSED,
      5,
    );
    expect(t.registry.write).not.toHaveBeenCalled();
    expect(out).toMatchObject({
      accepted: true,
      change: { field: 'status', after: 'paused' },
    });
  });

  it('Cancel changes nothing', async () => {
    const t = setup({ c1: card('live') });
    const out = await t.service.answer('bot', 'c1', false, 5);
    expect(t.registry.setStatus).not.toHaveBeenCalled();
    expect(out).toEqual({ accepted: false, change: null });
  });

  it('another person cannot answer it', async () => {
    const t = setup({ c1: card('paused', 9) });
    await expect(t.service.answer('bot', 'c1', true, 5)).rejects.toThrow(
      /already answered/,
    );
    expect(t.registry.setStatus).not.toHaveBeenCalled();
  });
});

describe('answering a card keeps a card made meanwhile (FX15 F8)', () => {
  it('only the answered card leaves the session; one added while it applied stays', async () => {
    // The stored session, written the way the database does: a top-level merge for
    // patchMetadata, one key at a time for the card writes.
    const store: { confirmations: Record<string, unknown> } = {
      confirmations: { c1: card('paused') },
    };
    const sessions = {
      ensure: jest.fn(async () => ({
        id: 's1',
        metadata: { confirmations: { ...store.confirmations } },
      })),
      patchMetadata: jest.fn(async (_id, patch: Record<string, any>) => {
        Object.assign(store, patch);
      }),
      keepConfirmation: jest.fn(async (_id, next: { id: string }) => {
        store.confirmations = { ...store.confirmations, [next.id]: next };
      }),
      dropConfirmation: jest.fn(async (_id, id: string) => {
        const rest = { ...store.confirmations };
        delete rest[id];
        store.confirmations = rest;
      }),
    };
    const registry = {
      write: jest.fn(),
      // Seen in the donors run at 1024: a turn made card c2 while c1 was being applied.
      setStatus: jest.fn(async (_id, status) => {
        await sessions.keepConfirmation('s1', { id: 'c2' });
        return { status };
      }),
    };
    const service = new AssistantCopilotConfirmService(
      { assertMember: jest.fn() } as never,
      sessions as never,
      { findOne: jest.fn(async () => null), update: jest.fn() } as never,
      registry as never,
    );
    await service.answer('bot', 'c1', true, 5);
    expect(Object.keys(store.confirmations)).toEqual(['c2']);
  });
});
