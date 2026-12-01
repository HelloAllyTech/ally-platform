import {
  templateParam,
  templateProblems,
  variableCount,
} from '../templates/template-limits';
import { TemplateContent } from '../templates/template.types';

const ok = (over: Partial<TemplateContent> = {}): TemplateContent => ({
  name: 'appointment_reminder',
  language: 'en',
  category: 'UTILITY',
  body: 'Hi {{1}}, your appointment is on {{2}} at {{3}}. See you then.',
  bodyExamples: ['Priya', 'Tue 2 Dec', '4:00 pm'],
  buttons: ['Confirm', 'Change', 'Cancel'],
  ...over,
});

describe('WA-B templateProblems (Meta’s limits)', () => {
  it('accepts a template within every limit', () => {
    expect(templateProblems(ok())).toEqual([]);
    expect(variableCount(ok().body)).toBe(3);
  });

  it.each([
    [{ name: 'Appointment Reminder' }, 'name_invalid'],
    [{ name: 'a'.repeat(513) }, 'name_too_long'],
    [{ language: 'english' }, 'language_invalid'],
    [{ body: '   ' }, 'body_empty'],
    [
      { body: 'Hi {{1}}. ' + 'x'.repeat(1030) + ' ok', bodyExamples: ['P'] },
      'body_too_long',
    ],
    [{ header: 'h'.repeat(61) }, 'header_too_long'],
    [{ header: 'Hi {{1}}' }, 'header_has_variable'],
    [{ footer: 'f'.repeat(61) }, 'footer_too_long'],
    [{ footer: 'Bye {{1}}' }, 'footer_has_variable'],
    [
      { body: 'Hi {{1}}, on {{3}} ok', bodyExamples: ['a', 'b', 'c'] },
      'variables_out_of_order',
    ],
    [
      { body: '{{1}} is booked for you', bodyExamples: ['a'] },
      'variable_at_edge',
    ],
    [
      { body: 'You are booked, {{1}}', bodyExamples: ['a'] },
      'variable_at_edge',
    ],
    [{ bodyExamples: ['Priya', '', '4 pm'] }, 'example_missing'],
    [{ bodyExamples: ['Priya'] }, 'example_missing'],
    [{ bodyExamples: ['Priya', 'x'.repeat(201), '4 pm'] }, 'example_too_long'],
    [
      { buttons: Array.from({ length: 11 }, (_, i) => `b${i}`) },
      'too_many_buttons',
    ],
    [{ buttons: ['Confirm', ' '] }, 'button_empty'],
    [{ buttons: ['c'.repeat(26)] }, 'button_too_long'],
    [{ buttons: ['Yes', 'yes'] }, 'button_duplicate'],
  ])('%j → %s', (over, problem) => {
    expect(templateProblems(ok(over as Partial<TemplateContent>))).toContain(
      problem,
    );
  });

  it('allows a variable to repeat', () => {
    expect(
      templateProblems(
        ok({
          body: 'Hi {{1}}, {{1}} again on {{2}} ok',
          bodyExamples: ['a', 'b'],
        }),
      ),
    ).toEqual([]);
  });

  it('checks the variable mapping', () => {
    expect(
      templateProblems(ok(), {
        variableMap: { '1': 'person_name', '2': 'entry_date' },
        requireMapped: true,
      }),
    ).toContain('variable_unmapped');
    expect(
      templateProblems(ok(), {
        variableMap: { '1': 'person_name', '2': 'entry_date' },
      }),
    ).toEqual([]);
    expect(
      templateProblems(ok(), {
        variableMap: {
          '1': 'person_name',
          '2': 'entry_date',
          '3': 'nope' as never,
        },
      }),
    ).toContain('variable_source_unknown');
  });

  it('never lets a health assistant say what the appointment is for', () => {
    const variableMap = {
      '1': 'person_name',
      '2': 'entry_date',
      '3': 'entry_title',
    } as const;
    expect(templateProblems(ok(), { variableMap })).toEqual([]);
    expect(templateProblems(ok(), { variableMap, health: true })).toEqual([
      'variable_not_for_health',
    ]);
    expect(
      templateProblems(ok(), {
        variableMap: {
          '1': 'person_name',
          '2': 'entry_date',
          '3': 'entry_time',
        },
        health: true,
      }),
    ).toEqual([]);
  });

  it('accepts a detail filled from a list field, with or without a fallback', () => {
    expect(
      templateProblems(ok(), {
        variableMap: {
          '1': 'person_name',
          '2': { list: 'volunteer_shifts', field: 'place' },
          '3': {
            list: 'volunteer_shifts',
            field: 'starts_at',
            fallback: 'entry_time',
          },
        },
      }),
    ).toEqual([]);
  });

  it('refuses a malformed field mapping or an unknown fallback', () => {
    for (const bad of [
      { list: 'Volunteer Shifts', field: 'place' },
      { list: 'volunteer_shifts', field: '' },
      { list: 'volunteer_shifts', field: 'place', fallback: 'nope' },
    ]) {
      expect(
        templateProblems(ok(), {
          variableMap: { '1': 'person_name', '2': bad as never },
        }),
      ).toContain('variable_source_unknown');
    }
  });

  it('never lets a health assistant fill a detail from a list field', () => {
    expect(
      templateProblems(ok(), {
        variableMap: {
          '1': 'person_name',
          '2': {
            list: 'appointments',
            field: 'clinic',
            fallback: 'entry_place',
          },
        },
        health: true,
      }),
    ).toEqual(['variable_not_for_health']);
  });
});

describe('WA-B templateParam', () => {
  it('cleans a value the way Meta accepts it', () => {
    expect(templateParam('  Priya\nSharma\t ')).toBe('Priya Sharma');
    expect(templateParam('a      b')).toBe('a b');
    expect(templateParam('')).toBeNull();
    expect(templateParam(null)).toBeNull();
    expect(templateParam('x'.repeat(2000))!.length).toBe(1024);
  });
});
