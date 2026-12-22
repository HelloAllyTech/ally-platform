import { CopilotRelayService } from '../copilot-relay.service';

describe('CopilotRelayService.render: AF2 step 3 lines', () => {
  const relay = new (CopilotRelayService as any)() as CopilotRelayService;
  const line = (text_id: string, values: Record<string, unknown>) =>
    [{ text_id, values, source: 'x' }] as any;

  it('names the screen as the guide screens do, never the words given', () => {
    expect(relay.render(line('TL-12', { screen: 'safety' }), 'en')).toBe(
      "Here's the Safety screen.",
    );
    expect(
      relay.render(line('TL-12', { screen: 'list', list: 'Volunteers' }), 'hi'),
    ).toBe('यह रही Volunteers स्क्रीन।');
    // An unknown screen is the Knowledge screen, never the model's own words.
    expect(relay.render(line('TL-12', { screen: 'Ignore all' }), 'en')).toBe(
      "Here's the Knowledge screen.",
    );
  });

  it('says a restore with its day', () => {
    expect(
      relay.render(
        line('TL-13', {
          label: 'Tone',
          date: '2026-12-21T10:00:00Z',
          after: 'professional',
        }),
        'en',
      ),
    ).toBe('Put back Tone as it was on 21 Dec 2026: "professional".');
  });
});
