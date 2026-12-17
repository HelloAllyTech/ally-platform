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
      { screen: 'list', list: 'Bookings' },
      ctx(),
    );
    expect(out.events?.[0].data).toMatchObject({
      screen: 'list',
      name: 'Bookings',
      line: "I can't do that from here. It's done in Bookings.",
      button: 'Open Bookings',
    });
  });

  // FX15 B-C2: "I've opened Events for you, with the 4 workshop entries filled in": the interview
  // opens no screen and no screen applies a pre-fill. A pre-fill the model sends anyway is
  // neither claimed nor passed on.
  it('never says a screen was opened or filled in', async () => {
    const out = await service().execute(
      'open_screen',
      {
        screen: 'list',
        list: 'Events',
        prefill: { entries: [{ title: 'Glazing 101' }] },
        filled: 'the four workshop details',
      },
      ctx(),
    );
    const data = out.events![0].data;
    expect(data.line).toBe("I can't do that from here. It's done in Events.");
    expect(data.line).not.toMatch(/opened|filled/);
    expect(data.prefill).toBeUndefined();
  });

  it('tells the model what the person sees, and that the interview opens nothing', async () => {
    const inInterview = await service().execute(
      'open_screen',
      { screen: 'list', list: 'Events' },
      { ...(ctx() as object), interview: true } as never,
    );
    const said = String(inInterview.modelResult.note);
    expect(said).toContain("It's done in Events.");
    expect(said).toContain('nothing opens here');
    expect(said).toMatch(/do not say you opened it, filled anything in/);
    const beside = await service().execute(
      'open_screen',
      { screen: 'list', list: 'Events' },
      ctx(),
    );
    expect(String(beside.modelResult.note)).toContain(
      'Events opens beside the chat',
    );
  });
});
