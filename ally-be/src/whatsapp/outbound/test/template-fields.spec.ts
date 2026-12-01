import { offeredField } from '../templates/template-fields';

describe('WA-B list fields a template detail may use', () => {
  it.each([
    ['place', 'text'],
    ['name', 'text'],
    ['starts_at', 'datetime'],
    ['day', 'date'],
    ['places', 'number'],
    ['service', 'select'],
    ['stage', 'text'],
    ['language', 'select'],
  ])('offers %s (%s)', (key, type) => {
    expect(offeredField({ key, type })).toBe(true);
  });

  it.each([
    ['notes', 'long_text'],
    ['volunteer', 'relation'],
    ['contact_email', 'email'],
    ['phone', 'phone'],
    ['agreed', 'boolean'],
    ['fee', 'money'],
  ])('leaves out %s: a %s field', (key, type) => {
    expect(offeredField({ key, type })).toBe(false);
  });

  it.each([
    'status',
    'visit_reason',
    'notes',
    'age',
    'date_of_birth',
    'allergies',
    'home_phone',
    'medical_history',
  ])('leaves out %s: private or internal by its name', (key) => {
    expect(offeredField({ key, type: 'text' })).toBe(false);
  });

  it('leaves out a field marked never stored or masked', () => {
    expect(
      offeredField({
        key: 'place',
        type: 'text',
        privacy: { never_store: true },
      }),
    ).toBe(false);
    expect(
      offeredField({ key: 'place', type: 'text', privacy: { masked: true } }),
    ).toBe(false);
  });
});
