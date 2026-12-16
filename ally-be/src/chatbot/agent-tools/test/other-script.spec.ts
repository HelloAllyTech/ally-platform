import {
  withOnlyOtherDetails,
  withoutOtherScriptText,
  withoutWords,
} from '../list-tools.service';

/** TF1 F16: a Hindi word searched against English entries found nothing. */
describe('withoutOtherScriptText', () => {
  it('drops a text filter written in Devanagari, keeps the rest', () => {
    expect(
      withoutOtherScriptText({
        title_contains: 'कंबल',
        what_changed_contains: 'कंबल',
        sort: '-date',
        limit: 5,
      }),
    ).toEqual({ sort: '-date', limit: 5 });
  });

  it('leaves an English search alone', () => {
    expect(
      withoutOtherScriptText({ title_contains: 'blanket drive', limit: 5 }),
    ).toBeNull();
    expect(
      withoutOtherScriptText({ title_contains: 'café', limit: 5 }),
    ).toBeNull();
  });
});

/** 10 Dec findings (#2): "lost my father" against a "Grief circle" entry found nothing. */
describe('withoutWords', () => {
  it('drops the words when words are all the lookup narrows by', () => {
    expect(
      withoutWords({
        who_its_for_contains: 'lost my father',
        name_contains: 'bereavement',
        sort: '-date',
        limit: 5,
      }),
    ).toEqual({ sort: '-date', limit: 5 });
  });

  it('keeps a lookup that a time, number or choice also narrows', () => {
    expect(
      withoutWords({ name_contains: 'yoga', starts_at_from: '2026-12-11' }),
    ).toBeNull();
    expect(withoutWords({ name_contains: 'yoga', seats_from: 3 })).toBeNull();
    expect(withoutWords({ name_contains: 'yoga', status: 'open' })).toBeNull();
  });

  it('leaves a lookup with no words alone', () => {
    expect(withoutWords({ limit: 5 })).toBeNull();
    expect(withoutWords({ name_contains: '', limit: 5 })).toBeNull();
  });
});

describe('withOnlyOtherDetails (FX15 B-C1)', () => {
  it('keeps the time, number or choice and drops the words', () => {
    expect(
      withOnlyOtherDetails({
        name_contains: 'workshop',
        starts_at_from: '2026-12-15',
        registration_open: 'yes',
        limit: 10,
      }),
    ).toEqual({
      starts_at_from: '2026-12-15',
      registration_open: 'yes',
      limit: 10,
    });
  });

  it('leaves words alone, and a lookup with no words, to the others', () => {
    expect(
      withOnlyOtherDetails({ name_contains: 'yoga', limit: 5 }),
    ).toBeNull();
    expect(withOnlyOtherDetails({ starts_at_from: '2026-12-15' })).toBeNull();
    expect(
      withOnlyOtherDetails({ name_contains: '', starts_at_from: '2026-12-15' }),
    ).toBeNull();
  });
});
