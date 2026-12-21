import {
  catalogLanguageFor,
  competencyNamesFor,
  pickLanguageVoices,
  VoicedCatalogLanguage,
} from '../service/lab-convert-mapping';
import { ageFrom } from '../service/roleplay-lab-convert.service';

const catalog: VoicedCatalogLanguage[] = [
  {
    language_id: 13,
    value: 'en-US',
    label: 'English (US)',
    translationCode: 'en',
    voices: [{ id: 'us-f', name: 'Ava', gender: 'female' }],
  },
  {
    language_id: 1,
    value: 'en-IN',
    label: 'English (India)',
    translationCode: 'en',
    voices: [
      { id: 'in-f', name: 'Anika', gender: 'female' },
      { id: 'in-m', name: 'Rahul', gender: 'male' },
      { id: 'in-x', name: 'Aarav', gender: null },
    ],
  },
  {
    language_id: 2,
    value: 'hi-IN',
    label: 'Hindi (India)',
    translationCode: 'hi',
    voices: [{ id: 'hi-f', name: 'Meera', gender: 'female' }],
  },
];

describe('lab convert mapping', () => {
  it('maps Lab skills to the ENACT competency names', () => {
    expect(competencyNamesFor('MS-06')).toEqual([
      'Empathy, Warmth & Genuineness',
    ]);
    expect(competencyNamesFor('ms-02')).toEqual(['Verbal Communication']);
    expect(competencyNamesFor('MS-99')).toEqual([]);
  });

  it('prefers the Indian variant of a language', () => {
    expect(catalogLanguageFor('en', catalog)?.language_id).toBe(1);
    expect(catalogLanguageFor('hi', catalog)?.language_id).toBe(2);
    expect(catalogLanguageFor('ta', catalog)).toBeUndefined();
  });

  it("casts the character's gender, else an unrecorded one, and skips unvoiced languages", () => {
    expect(pickLanguageVoices(['en', 'ta'], catalog, 'male', null)).toEqual({
      '1': 'in-m',
    });
    expect(pickLanguageVoices(['en', 'hi'], catalog, 'male', null)).toEqual({
      '1': 'in-m',
      '2': 'hi-f',
    });
    const noMale = [
      {
        ...catalog[1],
        voices: catalog[1].voices.filter((v) => v.id !== 'in-m'),
      },
    ];
    expect(pickLanguageVoices(['en'], noMale, 'male', null)).toEqual({
      '1': 'in-x',
    });
  });

  it('keeps the voice staff chose in the Lab when it belongs to the language', () => {
    expect(pickLanguageVoices(['en'], catalog, 'male', 'in-f')).toEqual({
      '1': 'in-f',
    });
    expect(pickLanguageVoices(['en'], catalog, 'male', 'hi-f')).toEqual({
      '1': 'in-m',
    });
  });

  it('reads an age from the character line', () => {
    expect(ageFrom('Arjun, a 34-year-old software engineer')).toBe(34);
    expect(ageFrom('a retired teacher')).toBeUndefined();
  });
});
