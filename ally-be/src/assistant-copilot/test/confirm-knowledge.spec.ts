import { AssistantCopilotConfirmService } from '../service/assistant-copilot-confirm.service';
import { withConfirmationWrites } from './session-writes.fixture';

/** An "add a passage" change card the copilot proposed (OX1 propose-first). */
const card = {
  id: 'c1',
  field: 'knowledge',
  label: 'Add a passage',
  before: null,
  after: 'Parking is free.',
  kind: 'change',
  knowledge: { op: 'add', text: 'Parking is free.', chapterId: 'ch-Hours' },
  reason: null,
  live: true,
  messageId: 'm1',
  requestedBy: 5,
  at: '2026-12-09T00:00:00Z',
};

function setup(waiting: boolean) {
  const registry = {
    write: jest.fn(),
    addPassage: jest.fn(async () => ({
      operationId: 'op-1',
      waitingForCredits: false,
      waiting,
    })),
  };
  const book = { addChunk: jest.fn() };
  const service = new AssistantCopilotConfirmService(
    { assertMember: jest.fn() } as never,
    {
      ensure: jest.fn(async () => ({
        id: 's1',
        metadata: { confirmations: { c1: card } },
      })),
      ...withConfirmationWrites(jest.fn()),
    } as never,
    { findOne: jest.fn(async () => null), update: jest.fn() } as never,
    registry as never,
    book as never,
  );
  return { service, registry, book };
}

describe('approving an added passage (Good Bots phase 2)', () => {
  it('on a live good bot, adds it through the registry, waiting to go live', async () => {
    const t = setup(true);
    const out = await t.service.answer('bot', 'c1', true, 5);
    expect(t.registry.addPassage).toHaveBeenCalledWith(
      'bot',
      5,
      { text: 'Parking is free.', chapterId: 'ch-Hours' },
      expect.objectContaining({ copilotMessageId: 'm1' }),
    );
    expect(t.book.addChunk).not.toHaveBeenCalled();
    expect(out).toMatchObject({
      accepted: true,
      change: {
        staged: true,
        // The History's words; the card shows it is waiting beside them.
        summary: 'Added a passage: “Parking is free.”',
      },
    });
  });

  it('before go-live, it is live at once', async () => {
    const t = setup(false);
    const out = await t.service.answer('bot', 'c1', true, 5);
    expect(out).toMatchObject({
      accepted: true,
      change: { staged: false, summary: 'Added a passage: “Parking is free.”' },
    });
  });

  it('Cancel adds nothing', async () => {
    const t = setup(true);
    await t.service.answer('bot', 'c1', false, 5);
    expect(t.registry.addPassage).not.toHaveBeenCalled();
  });
});
