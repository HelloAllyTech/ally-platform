import { ListFieldType } from '../../enum/list.enum';
import {
  choiceOf,
  displayValue,
  maskValue,
  normaliseOptions,
  normaliseValue,
  phoneE164,
} from '../list-fields';
import { ListRefusalException } from '../list-refusals';

const field = (type: ListFieldType, options: Record<string, unknown> = {}) => ({
  key: 'f',
  label: 'Field',
  type,
  options,
});

const why = (type: ListFieldType, value: unknown, options = {}) => {
  try {
    normaliseValue(field(type, options), value);
  } catch (err) {
    return (err as ListRefusalException).refusal;
  }
  return null;
};

describe('list fields (chunk 5a)', () => {
  it.each([
    [ListFieldType.TEXT, '  hi ', 'hi'],
    [ListFieldType.NUMBER, '12.5', 12.5],
    [ListFieldType.MONEY, 1500.555, 1500.56],
    [ListFieldType.DURATION, '50', 50],
    [ListFieldType.DATE, '2026-11-20', '2026-11-20'],
    [
      ListFieldType.DATETIME,
      '2026-11-20T11:15:00+05:30',
      '2026-11-20T11:15:00+05:30',
    ],
    [ListFieldType.BOOLEAN, 'yes', true],
    [ListFieldType.PHONE, '+91 98200-00001', '+919820000001'],
    [ListFieldType.EMAIL, 'a@b.co', 'a@b.co'],
    [ListFieldType.URL, 'https://ally.example/x', 'https://ally.example/x'],
    [
      ListFieldType.RELATION,
      'AAAAAAAA-0000-4000-8000-000000000000',
      'aaaaaaaa-0000-4000-8000-000000000000',
    ],
  ])('accepts a valid %s', (type, raw, expected) => {
    expect(normaliseValue(field(type), raw)).toEqual(expected);
  });

  it.each([
    ['Free', 0],
    ['free of charge', 0],
    ['मुफ़्त', 0],
    ['मोफत', 0],
    ['₹500', 500],
    ['Rs. 1,500', 1500],
    ['1,00,000', 100000],
    ['250/-', 250],
  ])('SV3-23 (E-23b): a fee written "%s" is %s', (raw, expected) => {
    expect(normaliseValue(field(ListFieldType.MONEY), raw)).toBe(expected);
  });

  it('SV3-23: words that are not money are still refused, and other numbers stay strict', () => {
    expect(why(ListFieldType.MONEY, 'ask us')).not.toBeNull();
    expect(why(ListFieldType.MONEY, '₹')).not.toBeNull();
    expect(why(ListFieldType.NUMBER, 'Free')).not.toBeNull();
    expect(why(ListFieldType.NUMBER, '1,500')).not.toBeNull();
  });

  it('treats empty as null', () => {
    expect(normaliseValue(field(ListFieldType.NUMBER), '')).toBeNull();
    expect(normaliseValue(field(ListFieldType.TEXT), undefined)).toBeNull();
  });

  it.each([
    [ListFieldType.NUMBER, 'ten'],
    [ListFieldType.DURATION, 1.5],
    [ListFieldType.DATE, '2026-02-30'],
    [ListFieldType.DATETIME, '2026-11-20T11:15:00'],
    [ListFieldType.DATETIME, '2026-11-20T25:15:00+05:30'],
    [ListFieldType.BOOLEAN, 'maybe'],
    [ListFieldType.PHONE, '12'],
    [ListFieldType.EMAIL, 'not an email'],
    [ListFieldType.URL, 'javascript:alert(1)'],
    [ListFieldType.RELATION, 'r_8f21'],
    [ListFieldType.TEXT, 42],
  ])('refuses an invalid %s (%p) with a plain reason', (type, raw) => {
    const refusal = why(type, raw);
    expect(refusal).toMatchObject({ code: 'invalid_value', field: 'f' });
    expect(refusal!.message).toMatch(/^Field isn't valid: .+\.$/);
  });

  it('checks a select against its values', () => {
    expect(
      why(ListFieldType.SELECT, 'booked', { values: ['booked'] }),
    ).toBeNull();
    expect(
      why(ListFieldType.SELECT, 'done', { values: ['booked', 'cancelled'] })!
        .message,
    ).toBe("Field isn't valid: it should be one of booked, cancelled.");
  });

  it('checks options per type', () => {
    expect(normaliseOptions('f', 'F', ListFieldType.MONEY, {})).toEqual({
      currency: 'INR',
    });
    expect(
      normaliseOptions('f', 'F', ListFieldType.RELATION, { to: 'slots' }),
    ).toEqual({ to: 'slots' });
    expect(
      normaliseOptions('f', 'F', ListFieldType.TEXT, { anything: 1 }),
    ).toEqual({});
    expect(() =>
      normaliseOptions('f', 'F', ListFieldType.RELATION, { to: 'Bad Key' }),
    ).toThrow(ListRefusalException);
    expect(() =>
      normaliseOptions('f', 'F', ListFieldType.SELECT, { values: ['a', 'a'] }),
    ).toThrow(ListRefusalException);
  });

  it('shows dates in their own wall time, and masks to the last 4 characters', () => {
    expect(
      displayValue(field(ListFieldType.DATETIME), '2026-11-19T11:15:00+05:30'),
    ).toBe('Thu 19 Nov 2026, 11:15');
    expect(displayValue(field(ListFieldType.DATE), '2026-11-20')).toBe(
      'Fri 20 Nov 2026',
    );
    expect(
      displayValue(field(ListFieldType.MONEY, { currency: 'INR' }), 1500),
    ).toBe('INR 1500');
    expect(maskValue('4111111111111234')).toBe('••••1234');
    expect(maskValue('123')).toBe('••••');
  });
});

/** FX1 P11 (TF2): one list held "9822011223" from the web and "+919800000201" from WhatsApp. */
describe('phone numbers in one format (E.164)', () => {
  it.each([
    ['9822011223', true, '+919822011223'],
    ['98220 11223', true, '+919822011223'],
    ['020 4100 7788', true, '+912041007788'],
    ['919800000201', true, '+919800000201'],
    ['+919800000201', true, '+919800000201'],
    ['0044 20 7946 0958', true, '+442079460958'],
    ['2079460958', false, '2079460958'],
    ['1098', true, '1098'],
  ])('%s (India: %s) → %s', (given, india, stored) => {
    expect(phoneE164(given as string, india as boolean)).toBe(stored);
  });
});

describe('choiceOf (FX15 B-C6)', () => {
  const languages = ['English', 'Hindi', 'Hinglish'];
  it('takes the choice as written, or in another case', () => {
    expect(choiceOf(['morning', 'evening'], 'evening')).toBe('evening');
    expect(choiceOf(['morning', 'evening'], 'Evening')).toBe('evening');
  });
  it("names a language code's choice, never the raw tag", () => {
    expect(choiceOf(languages, 'hi')).toBe('Hindi');
    expect(choiceOf(languages, 'hi-Latn')).toBe('Hinglish');
    expect(choiceOf(languages, 'en')).toBe('English');
  });
  it('refuses what names no choice', () => {
    expect(choiceOf(['morning', 'evening'], 'hi')).toBeNull();
    expect(choiceOf(languages, 'fr')).toBeNull();
  });
});

describe('SV3-23 (E-23b): "Free" as a fee on a number detail', () => {
  const fee = {
    key: 'fee',
    label: 'Fee',
    type: ListFieldType.NUMBER,
    options: {},
  };
  it('reads as 0 on a fee, and stays refused elsewhere', () => {
    expect(normaliseValue(fee, 'Free')).toBe(0);
    expect(normaliseValue(fee, 'मुफ्त')).toBe(0);
    expect(normaliseValue(fee, '250')).toBe(250);
    expect(() => normaliseValue(field(ListFieldType.NUMBER), 'Free')).toThrow(
      ListRefusalException,
    );
  });
});
