import {
  looksLikeHeader,
  normaliseImportPhone,
  parseCsv,
  previewContactCsv,
  splitTags,
} from '../contacts/contact-csv';

describe('WA-B contacts CSV', () => {
  it('reads quotes, commas and line breaks inside quotes, CRLF and a BOM', () => {
    expect(
      parseCsv(
        '﻿name,phone\r\n"Sharma, Priya","+91 98000 00011"\r\n"He said ""hi""",9800000012\n\n',
      ),
    ).toEqual([
      ['name', 'phone'],
      ['Sharma, Priya', '+91 98000 00011'],
      ['He said "hi"', '9800000012'],
    ]);
    expect(parseCsv('a,"line\nbreak",c')).toEqual([['a', 'line\nbreak', 'c']]);
  });

  it('normalises phone numbers to E.164 digits', () => {
    expect(normaliseImportPhone('+91 98000 00011')).toBe('919800000011');
    expect(normaliseImportPhone('98000-00011')).toBe('919800000011');
    expect(normaliseImportPhone('09800000011')).toBe('919800000011');
    expect(normaliseImportPhone('0044 7700 900123')).toBe('447700900123');
    expect(normaliseImportPhone('7700900123', '44')).toBe('447700900123');
    expect(normaliseImportPhone('12345')).toBeNull();
    expect(normaliseImportPhone('call me')).toBeNull();
    expect(normaliseImportPhone('+1234567890123456')).toBeNull();
  });

  it('spots a header row', () => {
    expect(looksLikeHeader(['Name', 'Phone', 'Tags'])).toBe(true);
    expect(looksLikeHeader(['Priya', '9800000011'])).toBe(false);
  });

  it('splits tags and drops repeats', () => {
    expect(splitTags('Volunteers; donors | volunteers, ')).toEqual([
      'Volunteers',
      'donors',
    ]);
  });

  it('previews with a mapping: good rows, and a bad row, a missing phone and a duplicate', () => {
    const csv = [
      'Name,Phone,Tags,Area',
      'Priya Test,98000 00011,volunteer;saturday,Andheri',
      'No Number,,volunteer,',
      'Bad,12345,,',
      'Priya again,+919800000011,,',
      'Ravi,9800000012,donor,Bandra',
    ].join('\n');
    const preview = previewContactCsv(csv, {
      phone: 1,
      name: 0,
      tags: 2,
      fields: { '3': 'area' },
    });
    expect(preview.header).toEqual(['Name', 'Phone', 'Tags', 'Area']);
    expect(preview.rows).toEqual([
      {
        line: 2,
        phoneE164: '919800000011',
        name: 'Priya Test',
        tags: ['volunteer', 'saturday'],
        fields: { area: 'Andheri' },
      },
      {
        line: 6,
        phoneE164: '919800000012',
        name: 'Ravi',
        tags: ['donor'],
        fields: { area: 'Bandra' },
      },
    ]);
    expect(preview.problems).toEqual([
      { line: 3, problem: 'missing_phone', value: '' },
      { line: 4, problem: 'bad_phone', value: '12345' },
      { line: 5, problem: 'duplicate', value: '+919800000011' },
    ]);
  });

  it('reads a file without a header', () => {
    const preview = previewContactCsv('9800000011,Priya', {
      phone: 0,
      name: 1,
    });
    expect(preview.header).toBeNull();
    expect(preview.rows[0]).toMatchObject({ line: 1, name: 'Priya' });
  });
});
