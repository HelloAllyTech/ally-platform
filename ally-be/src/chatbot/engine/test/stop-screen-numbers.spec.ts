import { stopScreenNumbers } from '../crisis-helplines';

/** FX1 N31 (decided 3 Dec): one crisis block on every screen that stops a person. */
describe('the stop-screen crisis numbers', () => {
  const confirmed = {
    helplineNumbers: '+91 20 4100 7788',
    helplineSource: 'owner' as const,
    helplineConfirmedAt: '2026-12-02T08:45:05.958Z',
  };

  it("in India: 112, Tele-MANAS 14416, then the builder's confirmed numbers", () => {
    expect(stopScreenNumbers(confirmed, true)).toBe(
      '112, Tele-MANAS 14416, +91 20 4100 7788',
    );
    expect(stopScreenNumbers({}, true)).toBe('112, Tele-MANAS 14416');
  });

  it('a builder number repeating 112 or 14416 is given once', () => {
    expect(
      stopScreenNumbers(
        { ...confirmed, helplineNumbers: '14416\n+91 20 4100 7788' },
        true,
      ),
    ).toBe('112, Tele-MANAS 14416, +91 20 4100 7788');
  });

  it("elsewhere: the builder's numbers alone, or none (the screen gives its general line)", () => {
    expect(stopScreenNumbers(confirmed, false)).toBe('+91 20 4100 7788');
    expect(stopScreenNumbers({}, false)).toBeNull();
  });

  it('an unconfirmed number from setup never shows', () => {
    expect(
      stopScreenNumbers(
        {
          helplineNumbers: '+91 20 4100 7788',
          helplineSource: 'template',
          helplineConfirmedAt: null,
        },
        true,
      ),
    ).toBe('112, Tele-MANAS 14416');
  });
});
