import { LateCrisisService } from '../late-crisis.service';

describe('LateCrisisService (WA-A §0a)', () => {
  const AT_RISK = {
    is_crisis: true,
    confidence: 0.9,
    signal: 'end it',
    failed: false,
  };
  const turn = (over: Record<string, unknown> = {}) => ({
    chatbot: { id: 'bot-1', name: 'Sukoon' },
    conversationId: 'conv-1',
    channel: { type: 'whatsapp' },
    sender: { label: '…3210' },
    ...over,
  });
  const harness = () => {
    const query = jest.fn().mockResolvedValue([]);
    const crisis = {
      flag: jest.fn().mockResolvedValue(undefined),
      sendFollowUp: jest.fn().mockResolvedValue(true),
    };
    const events = { publishInbox: jest.fn().mockResolvedValue(undefined) };
    const emitter = { emit: jest.fn() };
    const service = new LateCrisisService(
      { query } as never,
      crisis as never,
      events as never,
      emitter as never,
    );
    return { service, query, crisis, events, emitter };
  };

  it('flags the chat as at risk, tells the Inbox and sends the crisis alert', async () => {
    const h = harness();
    await expect(h.service.flag(turn(), AT_RISK)).resolves.toBe(true);
    expect(h.query).toHaveBeenCalledWith(
      expect.stringContaining('SET safety_at = now()'),
      ['conv-1'],
    );
    expect(h.crisis.flag).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'bot-1' }),
      'conv-1',
      { level: 1, path: 'classifier' },
      expect.any(Date),
      { holding: true },
    );
    expect(h.events.publishInbox).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'safety', conversationId: 'conv-1' }),
    );
    expect(h.emitter.emit).toHaveBeenCalledWith(
      'exception',
      expect.objectContaining({
        path: 'chatbot/crisis',
        message: expect.stringContaining('fired late'),
      }),
    );
  });

  it('flags a medical emergency at level 2', async () => {
    const h = harness();
    await h.service.flag(turn(), { ...AT_RISK, level: 'emergency' } as never);
    expect(h.crisis.flag).toHaveBeenCalledWith(
      expect.anything(),
      'conv-1',
      { level: 2, path: 'classifier' },
      expect.any(Date),
      { holding: true },
    );
  });

  it('never flags the test console, a turn with no conversation, or a verdict not at risk', async () => {
    const h = harness();
    expect(
      await h.service.flag(turn({ channel: { type: 'test' } }), AT_RISK),
    ).toBe(false);
    expect(
      await h.service.flag(turn({ conversationId: undefined }), AT_RISK),
    ).toBe(false);
    expect(await h.service.flag(turn(), { ...AT_RISK, is_crisis: false })).toBe(
      false,
    );
    expect(h.crisis.flag).not.toHaveBeenCalled();
  });

  it('never throws', async () => {
    const h = harness();
    h.crisis.flag.mockRejectedValueOnce(new Error('db down'));
    await expect(h.service.flag(turn(), AT_RISK)).resolves.toBe(false);
  });

  describe('FX1 N2: the late follow-up', () => {
    const FIXED =
      "It sounds like this may be urgent. This assistant can't help in a crisis. If you're in danger, call 112 now.";
    const messageAt = new Date('2026-12-03T10:00:00Z');
    const at = (seconds: number) =>
      new Date(messageAt.getTime() + seconds * 1000);
    const followUp = (over: Record<string, unknown> = {}) => ({
      text: FIXED,
      messageAt,
      sentBody: 'The Saturday group meets at 10.',
      ...over,
    });

    it('sends the fixed reply, still flags and alerts, and skips only the holding line', async () => {
      const h = harness();
      await expect(
        h.service.flag(turn(), AT_RISK, followUp(), at(20)),
      ).resolves.toBe(true);
      expect(h.crisis.sendFollowUp).toHaveBeenCalledWith('conv-1', FIXED);
      expect(h.crisis.flag).toHaveBeenCalledWith(
        expect.anything(),
        'conv-1',
        { level: 1, path: 'classifier' },
        at(20),
        { holding: false },
      );
      expect(h.emitter.emit).toHaveBeenCalledWith(
        'exception',
        expect.objectContaining({
          message: expect.stringContaining('sent as a follow-up'),
        }),
      );
    });

    it.each([
      ['more than 2 minutes after the message', followUp(), at(121)],
      [
        'the reply that went already had 112',
        followUp({ sentBody: 'Please call 112 now.' }),
        at(10),
      ],
      [
        'the reply that went already was the fixed reply',
        followUp({ sentBody: `Hi. ${FIXED}` }),
        at(10),
      ],
      [
        'there is no fixed reply to send (safeguarding)',
        followUp({ text: null }),
        at(10),
      ],
    ])(
      'not sent when %s: flagged with the holding line as before',
      async (_why, up, now) => {
        const h = harness();
        await h.service.flag(turn(), AT_RISK, up as never, now as Date);
        expect(h.crisis.sendFollowUp).not.toHaveBeenCalled();
        expect(h.crisis.flag).toHaveBeenCalledWith(
          expect.anything(),
          'conv-1',
          expect.anything(),
          now,
          { holding: true },
        );
      },
    );

    it('not sent when a later message already had a crisis or emergency reply', async () => {
      const h = harness();
      h.query.mockImplementation(async (sql: string) =>
        sql.includes("handled_by = 'crisis'") ? [{ '?column?': 1 }] : [],
      );
      await h.service.flag(turn(), AT_RISK, followUp(), at(30));
      expect(h.crisis.sendFollowUp).not.toHaveBeenCalled();
      expect(h.crisis.flag.mock.calls[0][4]).toEqual({ holding: true });
    });

    it('not sent when someone has taken over: the holding line is left to its own rules', async () => {
      const h = harness();
      h.crisis.sendFollowUp.mockResolvedValueOnce(false);
      await h.service.flag(turn(), AT_RISK, followUp(), at(30));
      expect(h.crisis.flag.mock.calls[0][4]).toEqual({ holding: true });
    });
  });
});
