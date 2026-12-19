import {
  asciiDigits,
  correctionFromSources,
  keepsFacts,
  tokensOf,
} from '../helpers/helper-guards';

describe('MESH5 helper guards: numbers, links and names come through exactly', () => {
  it('reads Indian-script digits as their value', () => {
    expect(asciiDigits('₹५०० या ௫')).toBe('₹500 या 5');
  });

  it('finds links, emails and numbers; a phone with spaces is one number', () => {
    const t = tokensOf(
      'Call 98765 43210 or mail help@ngo.org, see https://ngo.org/fees. Fee ₹1,200; 500, 600 seats.',
    );
    expect([...t.links]).toEqual(['https://ngo.org/fees']);
    expect([...t.emails]).toEqual(['help@ngo.org']);
    expect([...t.numbers].sort()).toEqual(['1200', '500', '600', '9876543210']);
  });

  const draft =
    'The fee is ₹1,200. Call Asha Trust on 98765 43210 or see https://asha.org/join.';

  it('passes a translation that keeps every fact (Devanagari digits allowed)', () => {
    const hi =
      'फ़ीस ₹१२०० है। Asha Trust को ९८७६५ ४३२१० पर कॉल करें या https://asha.org/join देखें।';
    expect(keepsFacts(draft, hi, ['Asha Trust']).ok).toBe(true);
  });

  it('fails one that changes a number, drops a link or a name, or adds a number', () => {
    const changed = keepsFacts(
      draft,
      'The fee is ₹1,500. Call Asha Trust on 98765 43210 or see https://asha.org/join.',
    );
    expect(changed).toMatchObject({
      ok: false,
      missing: ['1200'],
      added: ['1500'],
    });
    expect(
      keepsFacts(draft, 'The fee is ₹1,200. Call Asha Trust on 98765 43210.')
        .missing,
    ).toEqual(['https://asha.org/join']);
    expect(
      keepsFacts(
        draft,
        'फ़ीस ₹१२०० है। आशा ट्रस्ट को 9876543210 पर कॉल करें, https://asha.org/join',
        ['Asha Trust'],
      ).missing,
    ).toEqual(['Asha Trust']);
  });

  it('the fact-checker may correct only to a value the sources hold', () => {
    const sources = 'Fee: ₹1,500 a month. Phone 98765 11111.';
    const wrong = 'The fee is ₹1,200. Call 98765 43210.';
    expect(
      correctionFromSources(
        wrong,
        'The fee is ₹1,500. Call 98765 11111.',
        sources,
      ).ok,
    ).toBe(true);
    expect(
      correctionFromSources(
        wrong,
        'The fee is ₹1,800. Call 98765 11111.',
        sources,
      ),
    ).toMatchObject({ ok: false, added: ['1800'] });
  });
});
