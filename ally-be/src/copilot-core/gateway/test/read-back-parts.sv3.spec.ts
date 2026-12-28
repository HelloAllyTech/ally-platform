import { readBackHasParts } from '../copilot-gateway.service';

/** SV3-52: a saved phone on "Reaching a person" was reported as "nothing changed". */
describe('SV3-52 read-back of a part', () => {
  const back = {
    phone: '0712-555 0142',
    email: null,
    link: null,
    replyWithin: '1 day',
    handBackAfterMinutes: 30,
    emailAfterMinutes: null,
  };

  it('a card that set only the phone matches the whole value read back', () => {
    expect(readBackHasParts(back, { phone: ' 0712-555 0142 ' })).toBe(true);
  });

  it('a part that did not save does not match', () => {
    expect(readBackHasParts(back, { phone: '98765 43210' })).toBe(false);
    expect(
      readBackHasParts(back, { phone: '0712-555 0142', email: 'a@b.in' }),
    ).toBe(false);
  });

  it('plain values and empty cards never match by parts', () => {
    expect(readBackHasParts('hello', 'hello')).toBe(false);
    expect(readBackHasParts(back, {})).toBe(false);
  });
});
