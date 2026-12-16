import {
  HANDOVER_DEFAULTS,
  handoverContactOf,
  handoverMessage,
} from '../handover';

/**
 * FX15 N3: "kisi insaan se baat karni hai" mid-session got "the team usually replies in a few hours"
 * and nothing to call, while the session's ending said "write 'talk to a person' and I'll tell you
 * who you can contact". The hand-over line now carries the organisation's confirmed number.
 */
const NOW = new Date('2026-12-15T10:00:00Z');
const confirmed = {
  helplineNumbers: '+91 651 240 7070',
  helplineSource: 'owner' as const,
};

describe('FX15 N3: a hand-over says how to reach the organisation', () => {
  it('carries the confirmed number in the person’s language', () => {
    const contact = handoverContactOf(confirmed, 'Nanhe Kadam');
    expect(handoverMessage(HANDOVER_DEFAULTS, NOW, 'en', contact)).toBe(
      "I've asked the team to join. They usually reply within a few hours. You can also call Nanhe Kadam on +91 651 240 7070.",
    );
    expect(
      handoverMessage(HANDOVER_DEFAULTS, NOW, 'hi-latn', contact),
    ).toContain(
      'Aap Nanhe Kadam ko +91 651 240 7070 par bhi call kar sakte hain.',
    );
  });

  it('a number a template wrote and nobody confirmed is not given', () => {
    expect(
      handoverContactOf(
        {
          helplineNumbers: '+91 651 240 7070',
          helplineSource: 'template' as never,
        },
        'Nanhe Kadam',
      ),
    ).toBeNull();
  });

  it('without a number, the line is as before', () => {
    expect(handoverMessage(HANDOVER_DEFAULTS, NOW, 'en', null)).toBe(
      "I've asked the team to join. They usually reply within a few hours.",
    );
  });
});
