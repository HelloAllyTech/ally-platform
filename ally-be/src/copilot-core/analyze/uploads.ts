import { Injectable, Optional } from '@nestjs/common';
import { parse } from 'csv-parse/sync';
import { RedisService } from 'src/redis/service/redis.service';
import type { ColumnKind, Dataset } from './analyze.types';

/** A spreadsheet waits this long for the Copilot to read it. */
export const UPLOAD_TTL_S = 2 * 60 * 60;
export const UPLOAD_MAX_BYTES = 1024 * 1024;
export const UPLOAD_MAX_ROWS = 5000;
export const UPLOAD_MAX_COLUMNS = 40;
/** Files kept per person and bot at once (the newest win). */
export const UPLOADS_KEPT = 3;
const KEY = 'copilot:uploads:';

export interface UploadView {
  name: string;
  file: string;
  rows: number;
  columns: Array<{ key: string; kind: ColumnKind }>;
}

/**
 * A column's treatment by its header and values: a header that says name, phone, email or ID is
 * masked as one; long free text is a person's words. Every kept cell is scanned again by the
 * masker, so a phone in a column named "notes" is still a token.
 */
export function uploadColumnKind(header: string, values: string[]): ColumnKind {
  const h = header.toLowerCase();
  if (/e-?mail|ईमेल/.test(h)) return 'email';
  if (
    /phone|mobile|whats ?app|contact (no|number)|फ़ोन|फोन|मोबाइल|मोबाईल/.test(h)
  )
    return 'phone';
  if (/(^|\b)(name|naam)(\b|$)|नाम|parent|guardian|student|member name/.test(h))
    return 'name';
  if (
    /(^|\b)(id|roll|aadhaar|aadhar|pan|member ?no|reg(istration)? ?no)(\b|$)/.test(
      h,
    )
  )
    return 'id';
  const filled = values.filter((v) => v.trim());
  const avg = filled.length
    ? filled.reduce((n, v) => n + v.length, 0) / filled.length
    : 0;
  return avg > 60 ? 'text' : 'keep';
}

/** A spreadsheet's file name as a dataset name: `upload_<words>`. */
export const uploadName = (file: string) =>
  `upload_${
    file
      .toLowerCase()
      .replace(/\.(csv|tsv|txt)$/, '')
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 30) || 'sheet'
  }`;

/** CSV or TSV text as a dataset, or why it can't be read. */
export function readSheet(
  file: string,
  bytes: Buffer,
): Dataset | { refused: string } {
  if (bytes.length > UPLOAD_MAX_BYTES)
    return { refused: 'The file is over 1 MB.' };
  if (!/\.(csv|tsv|txt)$/i.test(file))
    return {
      refused:
        'Only CSV or TSV for now: save the sheet as CSV (File → Download → CSV).',
    };
  const text = bytes.toString('utf8').replace(/^\uFEFF/, '');
  const first = text.split(/\r?\n/, 1)[0] ?? '';
  const delimiter =
    (first.match(/\t/g)?.length ?? 0) > (first.match(/,/g)?.length ?? 0)
      ? '\t'
      : ',';
  let rows: string[][];
  try {
    rows = parse(text, {
      delimiter,
      skip_empty_lines: true,
      relax_column_count: true,
      to: UPLOAD_MAX_ROWS + 1,
    });
  } catch (err) {
    return {
      refused: `It isn't readable CSV (${(err as Error).message.slice(0, 120)}).`,
    };
  }
  const [head, ...body] = rows;
  if (!head?.length || !body.length)
    return { refused: 'The sheet has no rows under its header.' };
  if (head.length > UPLOAD_MAX_COLUMNS)
    return { refused: `More than ${UPLOAD_MAX_COLUMNS} columns.` };
  if (body.length > UPLOAD_MAX_ROWS)
    return { refused: `More than ${UPLOAD_MAX_ROWS} rows.` };
  const keys: string[] = [];
  head.forEach((h, i) => {
    let k =
      h
        .toLowerCase()
        .replace(/[^\p{L}\p{N}]+/gu, '_')
        .replace(/^_+|_+$/g, '')
        .slice(0, 40) || `column_${i + 1}`;
    while (keys.includes(k)) k = `${k}_${i + 1}`;
    keys.push(k);
  });
  const objects = body.map((r) =>
    Object.fromEntries(keys.map((k, i) => [k, (r[i] ?? '').trim()])),
  );
  return {
    name: uploadName(file),
    columns: keys.map((k, i) => ({
      key: k,
      kind: uploadColumnKind(
        head[i],
        objects.map((o) => o[k]),
      ),
    })),
    rows: objects,
  };
}

/**
 * AF3-X step 5: spreadsheets a builder gave the Copilot, kept for a while per person and bot. They
 * are read here (never by a model), masked like any dataset, and only ever reach a bot through a
 * change card the person approves.
 */
@Injectable()
export class CopilotUploads {
  private readonly local = new Map<string, { at: number; files: Dataset[] }>();

  constructor(@Optional() private readonly redis?: RedisService) {}

  private key(chatbotId: string, userId: number) {
    return `${KEY}${chatbotId}:${userId}`;
  }

  async list(chatbotId: string, userId: number): Promise<Dataset[]> {
    const key = this.key(chatbotId, userId);
    if (!this.redis) {
      const got = this.local.get(key);
      return got && got.at + UPLOAD_TTL_S * 1000 > Date.now() ? got.files : [];
    }
    const raw = await this.redis.get(key);
    try {
      return raw ? (JSON.parse(raw) as Dataset[]) : [];
    } catch {
      return [];
    }
  }

  async add(
    chatbotId: string,
    userId: number,
    file: string,
    bytes: Buffer,
  ): Promise<UploadView | { refused: string }> {
    const sheet = readSheet(file, bytes);
    if ('refused' in sheet) return sheet;
    const files = [
      sheet,
      ...(await this.list(chatbotId, userId)).filter(
        (f) => f.name !== sheet.name,
      ),
    ].slice(0, UPLOADS_KEPT);
    const key = this.key(chatbotId, userId);
    if (this.redis)
      await this.redis.set(key, JSON.stringify(files), UPLOAD_TTL_S);
    else this.local.set(key, { at: Date.now(), files });
    return {
      name: sheet.name,
      file: file.slice(0, 120),
      rows: sheet.rows.length,
      columns: sheet.columns.map((c) => ({ key: c.key, kind: c.kind })),
    };
  }
}
