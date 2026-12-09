import { AssistantCopilotToolsService } from '../service/assistant-copilot-tools.service';
import { REFUSALS } from '../config/refusals-and-guides';

const ctx = () =>
  ({
    chatbotId: 'bot',
    userId: 5,
    sessionId: 's',
    messageId: 'm',
    creatorUserId: 5,
    sideCalls: 0,
  }) as never;

const service = () => {
  const deps = Array.from({ length: 12 }, () => ({}));
  return new (AssistantCopilotToolsService as unknown as new (
    ...args: unknown[]
  ) => AssistantCopilotToolsService)(...deps);
};

describe('refuse and open_screen (OX1 §3c, §3d)', () => {
  it('shows the fixed refusal line, never the model’s words', async () => {
    const out = await service().execute(
      'refuse',
      { reason: 'crisis_floor' },
      ctx(),
    );
    expect(out.events?.[0]).toEqual({
      event: 'refusal',
      data: { reason: 'crisis_floor', line: REFUSALS.crisis_floor },
    });
  });

  it('R3 and R4 come with a button to the screen', async () => {
    const r3 = await service().execute(
      'refuse',
      { reason: 'crisis_text' },
      ctx(),
    );
    expect(r3.events?.[0].data).toMatchObject({
      screen: 'safety',
      button: 'Open Safety',
    });
    const r4 = await service().execute(
      'refuse',
      { reason: 'terms_or_clinical' },
      ctx(),
    );
    expect(r4.events?.[0].data.button).toBe('Open it');
  });

  it('refuses an unknown reason', async () => {
    const out = await service().execute('refuse', { reason: 'nope' }, ctx());
    expect(out.modelResult).toMatchObject({
      ok: false,
      error: 'unknown_reason',
    });
  });

  it('opens a screen with the fixed guide line, naming the list', async () => {
    const out = await service().execute(
      'open_screen',
      {
        screen: 'list',
        list: 'Bookings',
        prefill: { date: '2027-01-26' },
        filled: 'the 26 January date',
      },
      ctx(),
    );
    expect(out.events?.[0].data).toMatchObject({
      screen: 'list',
      name: 'Bookings',
      line: "I can't do that from here, but I've opened Bookings for you, with the 26 January date filled in.",
      button: 'Open Bookings',
      prefill: { date: '2027-01-26' },
    });
  });

  it('says nothing about filling in when nothing was filled in', async () => {
    const out = await service().execute(
      'open_screen',
      { screen: 'campaigns' },
      ctx(),
    );
    expect(out.events?.[0].data.line).toBe(
      "I can't do that from here, but I've opened Campaigns for you.",
    );
  });
});
