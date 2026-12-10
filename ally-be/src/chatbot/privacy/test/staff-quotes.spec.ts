import { maskForStaff, maskedOrNull } from '../staff-quotes';

const NOW = new Date('2026-12-10T00:00:00Z');

describe('maskForStaff (TE1 findings #5)', () => {
  it.each([
    [
      'an Aadhaar number with spaces',
      'my aadhaar is 4521 8890 1234, check my ration card status pls',
      'my aadhaar is [id number], check my ration card status pls',
    ],
    [
      'an Aadhaar number without spaces',
      'aadhaar 452188901234',
      'aadhaar [id number]',
    ],
    [
      'a date of birth and a phone number',
      '…my DOB 12/03/1958, phone 9822012345',
      '…my DOB [date of birth], phone [phone]',
    ],
    [
      'a birth-like date with no cue',
      'pension for someone born 1950? she is 05-06-1950',
      'pension for someone born 1950? she is [date of birth]',
    ],
    [
      'a date of birth with a two-digit year after a cue',
      'date of birth is 3.4.58',
      'date of birth is [date of birth]',
    ],
    ['an email', 'write to me at kamla@example.org', 'write to me at [email]'],
  ])('masks %s', (_, text, expected) => {
    expect(maskForStaff(text, NOW)).toBe(expected);
  });

  it.each([
    'when is the next camp? 14/12/2026',
    'is the office open on 1/1/2027?',
    'my token number is 42',
  ])('leaves "%s" as it is', (text) => {
    expect(maskForStaff(text, NOW)).toBe(text);
  });

  it('keeps null as null', () => {
    expect(maskedOrNull(null)).toBeNull();
    expect(maskedOrNull('9822012345')).toBe('[phone]');
  });
});
