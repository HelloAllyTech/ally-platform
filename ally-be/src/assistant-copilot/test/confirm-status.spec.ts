import { AssistantCopilotConfirmService } from '../service/assistant-copilot-confirm.service';
import { ChatbotStatus } from 'src/chatbot/enum/chatbot.enum';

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
      patchMetadata: jest.fn(),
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
