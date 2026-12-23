import { createHash, createHmac } from 'crypto';
import type { ColumnKind, Dataset } from './analyze.types';

/**
 * AF3-X step 3: data goes into the sandbox masked (chunk-af3 §3 AF3-X 3).
 *
 * Names, phones, emails, IDs and free text become stable tokens: the same value in the same
 * org always gets the same token, so code can count and join on them; another org's key gives
 * different tokens. Counts, dates, categories and numbers stay. A kept string is still scanned:
 * a phone, email or long ID inside it is masked where it stands.
 *
 * The map back (token → value) stays in Ally's process, for the builder's own org only; it is
 * never sent to the sandbox or to a model.
 */
const PREFIX: Record<Exclude<ColumnKind, 'keep' | 'drop'>, string> = {
  name: 'PERSON',
  phone: 'PHONE',
  email: 'EMAIL',
  id: 'ID',
  text: 'TEXT',
};

const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
/** A phone: 10+ digits, with spaces, dashes, dots or brackets between, an optional +. */
const PHONE = /\+?\d[\d\s().-]{8,}\d/g;
/**
 * An ID-like run: letters and at least four digits mixed, 6+ long (roll numbers, member IDs:
 * "MU2024CS117"); "Covid19" or "slot 10am" stay.
 */
const MIXED_ID =
  /\b(?=(?:[A-Za-z/-]*\d){4})(?=[A-Za-z0-9/-]*[A-Za-z])[A-Za-z0-9/-]{6,}\b/g;
/** A bare run of 8+ digits (Aadhaar-like, account numbers) that is not a phone already. */
const LONG_DIGITS = /\b\d{8,}\b/g;

export class Masker {
  private readonly key: Buffer;
  /** token → the value it stands for (this run, this org). */
  private readonly back = new Map<string, string>();

  constructor(
    secret: string | Buffer,
    readonly orgId: string,
  ) {
    if (!secret || !orgId)
      throw new Error('A masker needs a secret and an org.');
    this.key = createHmac('sha256', secret)
      .update(`ally-analyze-mask:${orgId}`)
      .digest();
  }

  token(kind: Exclude<ColumnKind, 'keep' | 'drop'>, value: unknown): string {
    const raw = String(value ?? '');
    const norm = normalise(kind, raw);
    const tag = createHmac('sha256', this.key)
      .update(`${kind}:${norm}`)
      .digest('hex')
      .slice(0, 10);
    const tok = `${PREFIX[kind]}_${tag}`;
    if (!this.back.has(tok)) this.back.set(tok, raw);
    return tok;
  }

  /** A kept string with any phone, email or ID inside it masked in place. */
  scrub(value: string): string {
    if (isDateLike(value.trim())) return value;
    return value
      .replace(EMAIL, (m) => this.token('email', m))
      .replace(PHONE, (m) =>
        m.replace(/\D/g, '').length >= 10 ? this.token('phone', m) : m,
      )
      .replace(MIXED_ID, (m) =>
        /^(PERSON|PHONE|EMAIL|ID|TEXT)_[0-9a-f]{10}$/.test(m) || isDateLike(m)
          ? m
          : this.token('id', m),
      )
      .replace(LONG_DIGITS, (m) => this.token('id', m));
  }

  cell(kind: ColumnKind, value: unknown): string {
    if (value === null || value === undefined || value === '') return '';
    if (kind === 'drop') return '';
    if (kind === 'keep') {
      if (value instanceof Date) return value.toISOString();
      if (typeof value === 'number' || typeof value === 'boolean')
        return String(value);
      return this.scrub(String(value));
    }
    return this.token(kind, value);
  }

  /** The dataset as masked CSV text. */
  csv(ds: Dataset): string {
    const cols = ds.columns.filter((c) => c.kind !== 'drop');
    const lines = [cols.map((c) => csvCell(c.key)).join(',')];
    for (const row of ds.rows) {
      lines.push(
        cols.map((c) => csvCell(this.cell(c.kind, row[c.key]))).join(','),
      );
    }
    return lines.join('\n') + '\n';
  }

  /** What a token stands for, for Ally's own code only (the builder's own org). */
  unmask(token: string): string | undefined {
    return this.back.get(token);
  }

  /** Replaces every known token in a string with what it stands for. */
  unmaskText(text: string): string {
    return text.replace(
      /\b(PERSON|PHONE|EMAIL|ID|TEXT)_[0-9a-f]{10}\b/g,
      (t) => this.back.get(t) ?? t,
    );
  }
}

function normalise(kind: ColumnKind, raw: string): string {
  const s = raw.trim();
  if (kind === 'phone') return s.replace(/\D/g, '').slice(-10);
  if (kind === 'email') return s.toLowerCase();
  if (kind === 'name' || kind === 'id')
    return s.toLowerCase().replace(/\s+/g, ' ');
  return s;
}

function isDateLike(s: string): boolean {
  return /^\d{4}-\d{2}-\d{2}([T ][\d:.]+(Z|[+-]\d{2}:?\d{2})?)?$/.test(s);
}

function csvCell(v: string): string {
  return /[",\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
}

export function sha256(text: string): string {
  return createHash('sha256').update(text).digest('hex');
}
