import { sameValue } from '../service/assistant-copilot-tools.service';

/**
 * FX15: "Chat page limits: saved with no change" and a time zone card Asia/Kolkata → Asia/Kolkata.
 * A value the good bot already has is no change; key order doesn't make it one.
 */
describe('sameValue (FX15 no-op cards)', () => {
  it('sees the same value', () => {
    expect(sameValue('Asia/Kolkata', 'Asia/Kolkata')).toBe(true);
    expect(
      sameValue(
        { messagesPerVisitorPerHour: 60, dailyCapPerBot: 2000 },
        { dailyCapPerBot: 2000, messagesPerVisitorPerHour: 60 },
      ),
    ).toBe(true);
    expect(sameValue(['en', 'hi'], ['en', 'hi'])).toBe(true);
  });

  it('sees a change', () => {
    expect(sameValue('Asia/Kolkata', 'Asia/Dubai')).toBe(false);
    expect(sameValue({ dailyCapPerBot: 2000 }, { dailyCapPerBot: 1000 })).toBe(
      false,
    );
    expect(sameValue(['en', 'hi'], ['hi', 'en'])).toBe(false);
    expect(sameValue(null, '')).toBe(false);
  });
});
