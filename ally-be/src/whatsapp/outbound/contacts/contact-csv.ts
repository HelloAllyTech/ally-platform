/**
 * WA-B §2: reading a contacts CSV. Pure, so the preview and the import read it the same way.
 *
 * Quoted fields (with commas, quotes doubled, line breaks inside), CRLF or LF, and a byte-order
 * mark are handled. A column mapping says which column holds the phone, the name, the tags and
 * any custom fields.
 */

export const CONTACT_IMPORT_LIMITS = {
  maxRows: 5000,
  maxBytes: 2_000_000,
  maxTags: 20,
  tagMax: 40,
  nameMax: 120,
  fieldKeyMax: 40,
  fieldValueMax: 500,
  maxFields: 20,
} as const;

/** Which column (0-based) holds what. */
export interface ContactColumnMapping {
  phone: number;
  name?: number;
  /** Tags in one column, separated by `;`, `|` or `,`. */
  tags?: number;
  /** Custom fields: column → field name. */
  fields?: Record<string, string>;
}

/** Why a row can't be imported. Plain words in `wa-b-copy.ts`. */
export type ContactRowProblem = 'missing_phone' | 'bad_phone' | 'duplicate';

export interface ParsedContactRow {
  /** The line in the file (1-based, counting the header). */
  line: number;
  phoneE164: string;
  name: string | null;
  tags: string[];
  fields: Record<string, string>;
}

export interface ContactCsvPreview {
  /** The first row, when it looks like a header. */
  header: string[] | null;
  /** Up to 5 rows as read, for the column mapping. */
  sample: string[][];
  rows: ParsedContactRow[];
  problems: { line: number; problem: ContactRowProblem; value: string }[];
  totalLines: number;
}

/** Split CSV text into rows of cells. */
export function parseCsv(text: string): string[][] {
  const input = text.replace(/^﻿/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (quoted) {
      if (ch === '"') {
        if (input[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          quoted = false;
        }
      } else {
        cell += ch;
      }
      continue;
    }
    if (ch === '"' && cell.trim() === '') {
      quoted = true;
      cell = '';
    } else if (ch === ',') {
      row.push(cell.trim());
      cell = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && input[i + 1] === '\n') i++;
      row.push(cell.trim());
      rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  if (cell !== '' || row.length) {
    row.push(cell.trim());
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => c !== ''));
}

/**
 * A phone number as E.164 digits (no `+`), or null. A number without a country code takes
 * `defaultCountryCode` (10 digits, as in India). Fewer than 10 digits or more than 15 is refused
 * (SB1's rule).
 */
export function normaliseImportPhone(
  raw: string,
  defaultCountryCode = '91',
): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (/[a-z]/i.test(trimmed)) return null;
  const international = trimmed.startsWith('+') || trimmed.startsWith('00');
  let digits = trimmed.replace(/\D/g, '');
  if (trimmed.startsWith('00')) digits = digits.slice(2);
  if (!international) {
    if (digits.length === 11 && digits.startsWith('0'))
      digits = digits.slice(1);
    if (digits.length === 10) digits = `${defaultCountryCode}${digits}`;
  }
  return digits.length >= 10 && digits.length <= 15 ? digits : null;
}

const HEADER_WORDS =
  /^(phone|mobile|number|whatsapp|contact|name|tags?|e\.?164)$/i;

/** True when the first row reads like column names rather than a contact. */
export function looksLikeHeader(row: string[]): boolean {
  return (
    row.some((c) => HEADER_WORDS.test(c.trim())) &&
    !row.some((c) => normaliseImportPhone(c) !== null)
  );
}

export function splitTags(raw: string): string[] {
  const seen = new Set<string>();
  const tags: string[] = [];
  for (const part of raw.split(/[;|,]/)) {
    const tag = part
      .trim()
      .replace(/\s+/g, ' ')
      .slice(0, CONTACT_IMPORT_LIMITS.tagMax);
    const key = tag.toLowerCase();
    if (!tag || seen.has(key)) continue;
    seen.add(key);
    tags.push(tag);
    if (tags.length >= CONTACT_IMPORT_LIMITS.maxTags) break;
  }
  return tags;
}

/** Read the file with a mapping: the rows to import and each bad row's problem. */
export function previewContactCsv(
  text: string,
  mapping: ContactColumnMapping,
  options: { defaultCountryCode?: string; hasHeader?: boolean } = {},
): ContactCsvPreview {
  const all = parseCsv(text);
  const hasHeader =
    options.hasHeader ?? (all[0] ? looksLikeHeader(all[0]) : false);
  const header = hasHeader ? (all[0] ?? null) : null;
  const body = (hasHeader ? all.slice(1) : all).slice(
    0,
    CONTACT_IMPORT_LIMITS.maxRows,
  );
  const first = hasHeader ? 2 : 1;
  const seen = new Set<string>();
  const rows: ParsedContactRow[] = [];
  const problems: ContactCsvPreview['problems'] = [];

  body.forEach((cells, index) => {
    const line = first + index;
    const rawPhone = cells[mapping.phone] ?? '';
    if (!rawPhone.trim()) {
      problems.push({ line, problem: 'missing_phone', value: '' });
      return;
    }
    const phoneE164 = normaliseImportPhone(
      rawPhone,
      options.defaultCountryCode,
    );
    if (!phoneE164) {
      problems.push({
        line,
        problem: 'bad_phone',
        value: rawPhone.slice(0, 40),
      });
      return;
    }
    if (seen.has(phoneE164)) {
      problems.push({
        line,
        problem: 'duplicate',
        value: rawPhone.slice(0, 40),
      });
      return;
    }
    seen.add(phoneE164);
    const fields: Record<string, string> = {};
    for (const [column, key] of Object.entries(mapping.fields ?? {}).slice(
      0,
      CONTACT_IMPORT_LIMITS.maxFields,
    )) {
      const name = key.trim().slice(0, CONTACT_IMPORT_LIMITS.fieldKeyMax);
      const value = (cells[Number(column)] ?? '').trim();
      if (name && value)
        fields[name] = value.slice(0, CONTACT_IMPORT_LIMITS.fieldValueMax);
    }
    const name =
      mapping.name !== undefined
        ? (cells[mapping.name] ?? '')
            .trim()
            .slice(0, CONTACT_IMPORT_LIMITS.nameMax) || null
        : null;
    rows.push({
      line,
      phoneE164,
      name,
      tags:
        mapping.tags !== undefined ? splitTags(cells[mapping.tags] ?? '') : [],
      fields,
    });
  });

  return {
    header,
    sample: body.slice(0, 5),
    rows,
    problems,
    totalLines: all.length,
  };
}
