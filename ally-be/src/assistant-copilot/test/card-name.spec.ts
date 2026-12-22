import {
  carriesName,
  withWords,
} from '../service/assistant-copilot-tools.service';

/**
 * FX15 D-3: an Instructions card read "You answer for {name}." in Was and Now. Instructions keep
 * `{name}` (RX1 H2); the card says what it reads as.
 */
describe("A card shows the bot's name, never {name} (FX15 D-3)", () => {
  const card = {
    field: 'instructions',
    before: 'You answer for {name}. Help people give and volunteer.',
    after:
      'You answer for {name}. Help people give and volunteer. Never ask anyone for cash.',
  };

  it('fills it from the name', () => {
    const worded = withWords(card, 'MT Annapurna Food Bank');
    expect(worded.beforeText).toContain(
      'You answer for MT Annapurna Food Bank.',
    );
    expect(worded.afterText).toContain(
      'You answer for MT Annapurna Food Bank.',
    );
    expect(`${worded.beforeText}${worded.afterText}`).not.toContain('{name}');
    // What Approve writes keeps the token, so a rename still reaches it.
    expect(worded.after).toContain('{name}');
  });

  it('a bot with no name yet reads "the organisation"', () => {
    expect(withWords(card, null).beforeText).toContain(
      'You answer for the organisation.',
    );
  });

  it('only a card carrying {name} needs the name', () => {
    expect(carriesName(card.before)).toBe(true);
    expect(carriesName('Hi there', ['en'], null)).toBe(false);
  });
});
