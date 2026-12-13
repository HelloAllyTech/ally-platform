import { maskIdentityNumbers } from '../identity-mask';
import { maskForStaff } from '../staff-quotes';

const NOW = new Date('2026-12-11T00:00:00Z');

describe('maskIdentityNumbers: what is stored, on every pack (RX1 G1)', () => {
  it.each([
    [
      'an Aadhaar number',
      'my aadhaar is 4521 8890 1234, UDID kab milega?',
      'my aadhaar is [id number], UDID kab milega?',
    ],
    ['a PAN', 'PAN ABCDE1234F hai mera', 'PAN [id number] hai mera'],
    ['a passport number', 'passport K1234567', 'passport [id number]'],
    ['a voter ID', 'voter id ABC1234567 lost', 'voter id [id number] lost'],
    [
      'a date of birth after a cue',
      'DOB 12/03/1958, name Kamla',
      'DOB [date of birth], name Kamla',
    ],
  ])('masks %s', (_, text, expected) => {
    expect(maskIdentityNumbers(text, NOW)).toBe(expected);
  });

  it.each([
    [
      'a phone number, which callbacks and bookings need',
      'call me on 9822012345',
    ],
    [
      'a 12-digit phone with the country code, which is not an Aadhaar number',
      'my number is 919822012345',
    ],
    ['a phone with +91', 'whatsapp +91 98220 12345'],
    ['an email', 'write to kamla@example.org'],
    ['an appointment date', 'can I come on 14/12/2026?'],
    ['an ordinary sentence', 'what are your timings?'],
  ])('keeps %s', (_, text) => {
    expect(maskIdentityNumbers(text, NOW)).toBe(text);
  });

  it('is safe on empty text', () => {
    expect(maskIdentityNumbers('', NOW)).toBe('');
    expect(maskIdentityNumbers(null, NOW)).toBe('');
  });
});

describe('maskForStaff: a 12-digit phone is a phone, not an ID (RX1 G1)', () => {
  it('reads 919822012345 as a phone number', () => {
    expect(maskForStaff('my number is 919822012345', NOW)).toBe(
      'my number is [phone]',
    );
  });

  it('still reads a spaced Aadhaar number as an ID', () => {
    expect(maskForStaff('aadhaar 4521 8890 1234', NOW)).toBe(
      'aadhaar [id number]',
    );
  });

  it("masks a visitor's name when it is known", () => {
    expect(
      maskForStaff('I am Kamla Devi, need my pension', NOW, ['Kamla Devi']),
    ).toBe('I am [name], need my pension');
  });
});
