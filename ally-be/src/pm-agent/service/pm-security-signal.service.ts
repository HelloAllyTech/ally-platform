import { Injectable } from '@nestjs/common';
import { createHash } from 'crypto';
import { returnedRows } from 'src/product-hub/front-door/hub-events';
import { DataSource, EntityManager } from 'typeorm';
import type {
  IngestSecurityCheckDto,
  IngestSecurityCheckResult,
  SecurityFindingDto,
  WeakPackageDto,
} from '../dto/pm-security-signal.dto';

/**
 * How every security check note's `sourceRef` starts. What follows the service tells the two
 * kinds apart: `:packages:` is measured by a scanner, `:code:` is an AI reviewer's judgement. The
 * PRD engine weighs them differently, so these words must not change.
 */
export const SECURITY_NOTE_REF = 'security_check:';
/** Code notes one service may add in a run, worst first, so a bad week can't flood the Hub. */
export const MAX_CODE_NOTES = 10;
/** The Hub agent reads this much of a note (`GENERATOR_LIMITS.NOTE_BODY_MAX`). */
const BODY_MAX = 4000;

const RANK = { critical: 0, high: 1, unrated: 2, medium: 2, low: 3 } as const;
const FIX_WORDS = {
  available: 'fix available',
  breaking: 'fix needs a major upgrade',
  none: 'no fix yet',
} as const;

/** Says so when it cuts: a list that just stops reads as the whole list. */
const cut = (text: string) => {
  const more = ' … (cut: the rest is left out)';
  return text.length <= BODY_MAX
    ? text
    : text.slice(0, BODY_MAX - more.length) + more;
};

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
const hash = (text: string) =>
  createHash('sha1').update(text).digest('hex').slice(0, 24);

/**
 * The quarter is part of every ref. The Hub agent looks back 120 days, so a weakness still open
 * after that would drop out of its sight; a new quarter says it again, once.
 */
const quarter = (at: Date) =>
  `${at.getUTCFullYear()}Q${Math.floor(at.getUTCMonth() / 3) + 1}`;

const packageWords = (p: WeakPackageDto) =>
  `${[p.name, p.version].filter(Boolean).join(' ')} (${[p.advisory, FIX_WORDS[p.fix]].filter(Boolean).join(', ')})`;

export interface SecurityNote {
  /** Everything but the hash: an older note under the same subject is replaced by this one. */
  subject: string;
  sourceRef: string;
  body: string;
}

const note = (
  subject: string,
  same: string,
  lines: string[],
  now: Date,
): SecurityNote => ({
  subject,
  sourceRef: `${subject}${hash(`${quarter(now)}|${same}`)}`,
  body: cut(lines.filter(Boolean).join('\n')),
});

export const packagesSubject = (service: string) =>
  `${SECURITY_NOTE_REF}${service}:packages:`;

/** One note for all of a service's weak packages: upgrading them is one piece of work. */
export function packagesNote(
  service: string,
  packages: WeakPackageDto[],
  now: Date,
): SecurityNote | null {
  if (!packages.length) return null;
  const sorted = [...packages].sort(
    (a, b) => RANK[a.severity] - RANK[b.severity] || (a.name < b.name ? -1 : 1),
  );
  const of = (severity: WeakPackageDto['severity']) =>
    sorted.filter((p) => p.severity === severity);
  const list = (heading: string, severity: WeakPackageDto['severity']) => {
    const rows = of(severity);
    return rows.length
      ? `${heading}: ${rows.map(packageWords).join('; ')}.`
      : '';
  };
  const unrated = of('unrated').length;
  const fixable = sorted.filter((p) => p.fix === 'available').length;
  return note(
    packagesSubject(service),
    sorted.map((p) => `${p.name}:${p.severity}:${p.fix}`).join('|'),
    [
      `From the weekly security check: ${service} uses ${plural(sorted.length, 'outside package')} with known serious weaknesses ` +
        `(${of('critical').length} critical, ${of('high').length} high${unrated ? `, ${unrated} not rated` : ''}). ` +
        `${fixable} can be fixed without a major upgrade.`,
      list('Critical', 'critical'),
      list('High', 'high'),
      list('Not rated', 'unrated'),
    ],
    now,
  );
}

/**
 * One note per file the review found something in, worst first. The model words the same problem
 * differently each week, so what makes a note the same is its file and how severe its findings
 * are, never their titles or line numbers.
 */
export function codeNotes(
  service: string,
  findings: SecurityFindingDto[],
  now: Date,
): SecurityNote[] {
  const files = new Map<string, SecurityFindingDto[]>();
  for (const f of findings) {
    if (f.severity === 'low') continue;
    files.set(f.file, [...(files.get(f.file) ?? []), f]);
  }
  return [...files.entries()]
    .map(([file, rows]) => ({
      file,
      rows: rows.sort((a, b) => RANK[a.severity] - RANK[b.severity]),
    }))
    .sort((a, b) => RANK[a.rows[0].severity] - RANK[b.rows[0].severity])
    .map(({ file, rows }) =>
      note(
        `${SECURITY_NOTE_REF}${service}:code:${hash(file)}:`,
        rows.map((f) => f.severity).join('|'),
        [
          `From the weekly security check (AI code review): ${plural(rows.length, 'problem')} in ${service}, ${file}.`,
          ...rows.map((f) =>
            [
              `${f.severity[0].toUpperCase()}${f.severity.slice(1)}: ${f.title}${f.line ? ` (line ${f.line})` : ''}.`,
              f.what,
              f.impact && `Impact: ${f.impact}`,
              f.fix && `Fix: ${f.fix}`,
            ]
              .filter(Boolean)
              .join(' '),
          ),
        ],
        now,
      ),
    );
}

/**
 * Files the weekly security check's results as Product Hub notes, where the PRD engine reads
 * them. They carry the source `pm_agent` (a note no person wrote) and are told apart by their
 * `sourceRef`. The same result next week adds nothing; a changed one replaces its older note, so
 * a subject has at most one live note, but for one a draft already cites. A note is never edited:
 * the older one is withdrawn.
 *
 * Only what was checked is touched: a scan or a review that failed is absent from the body, and
 * leaves the service's older notes as they are.
 */
@Injectable()
export class PmSecuritySignalService {
  constructor(private readonly db: DataSource) {}

  async ingest(
    dto: IngestSecurityCheckDto,
    now = new Date(),
  ): Promise<IngestSecurityCheckResult> {
    const code = codeNotes(dto.service, dto.findings, now);
    const notes = { created: 0, unchanged: 0, withdrawn: 0, leftOut: 0 };
    notes.leftOut = Math.max(0, code.length - MAX_CODE_NOTES);
    await this.db.transaction(async (m) => {
      if (dto.packages) {
        const packages = packagesNote(dto.service, dto.packages, now);
        // Nothing serious left: the older note no longer holds.
        if (packages) await this.file(m, packages, notes);
        else
          notes.withdrawn += await this.withdraw(
            m,
            packagesSubject(dto.service),
            null,
          );
      }
      // A review reads only a week's changes, so what it does not mention is not known to be fixed.
      for (const n of code.slice(0, MAX_CODE_NOTES))
        await this.file(m, n, notes);
    });
    return { notes };
  }

  private async file(
    m: EntityManager,
    n: SecurityNote,
    notes: IngestSecurityCheckResult['notes'],
  ): Promise<void> {
    // A result that went away and came back within the quarter: its note counts again.
    const out: unknown = await m.query(
      `INSERT INTO "product_hub_notes" ("source", "authorUserId", "body", "input", "sourceRef")
       VALUES ('pm_agent', NULL, $1, 'typed', $2)
       ON CONFLICT ("sourceRef") WHERE "sourceRef" IS NOT NULL
       DO UPDATE SET "withdrawnAt" = NULL WHERE "product_hub_notes"."withdrawnAt" IS NOT NULL
       RETURNING "id"`,
      [n.body, n.sourceRef],
    );
    if (returnedRows(out).length) notes.created += 1;
    else notes.unchanged += 1;
    notes.withdrawn += await this.withdraw(m, n.subject, n.sourceRef);
  }

  /**
   * Withdraws the subject's live notes but `keep`. Never one a product owner moved to the Roadmap,
   * nor one a draft cites: the draft would lose the words it rests on.
   */
  private async withdraw(
    m: EntityManager,
    subject: string,
    keep: string | null,
  ): Promise<number> {
    const out: unknown = await m.query(
      `UPDATE "product_hub_notes" n SET "withdrawnAt" = now()
        WHERE starts_with(n."sourceRef", $1) AND n."sourceRef" IS DISTINCT FROM $2::varchar
          AND n."withdrawnAt" IS NULL AND n."movedAt" IS NULL
          AND NOT EXISTS (SELECT 1 FROM "product_hub_draft_signals" s WHERE s."noteId" = n."id")
        RETURNING n."id"`,
      [subject, keep],
    );
    return returnedRows(out).length;
  }
}
