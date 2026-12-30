import { createHash } from 'crypto';
import { TrackItemType } from 'src/track/type/track.type';
import {
  CourseCheckReport,
  CourseCheckResult,
  CourseFile,
  CourseFileItem,
} from 'src/track/type/course-file.type';
import type { AnswerKeyDispute } from 'src/course-copilot/service/specialists/answer-key-check.specialist';
import type { CourseReviewFinding } from 'src/course-copilot/type/course-copilot.type';

/**
 * The builder's own checks on top of the code checks (plan: "Checks" 4, 5
 * and 9). Checks 4 and 9 ask a model, so they run only when the builder asks
 * (`check_answer_keys`, `review_course`); their results are kept on the
 * report with the hash of the file they read, and count only while the file
 * is unchanged. Check 5 is code over the Lab catalog.
 */

/** What the Lab catalog says about one roleplay, as check 5 reads it. */
export interface LabRoleplayFacts {
  code: string;
  playable: boolean;
  languages: string[];
  focusSkills: string[];
}

const items = (file: CourseFile): CourseFileItem[] =>
  (file.sections ?? []).flatMap((s) => s.items ?? []);

/** A stable hash of the file: the same file always gives the same hash. */
export function fileHash(file: CourseFile): string {
  return createHash('sha256')
    .update(stableJson(file))
    .digest('hex')
    .slice(0, 16);
}

function stableJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(',')}]`;
  if (value && typeof value === 'object') {
    const keys = Object.keys(value as object).sort();
    return `{${keys
      .map(
        (k) =>
          `${JSON.stringify(k)}:${stableJson((value as Record<string, unknown>)[k])}`,
      )
      .join(',')}}`;
  }
  return JSON.stringify(value ?? null);
}

/** The quiz items whose questions have an answer key to check. */
export function keyedQuizzes(file: CourseFile): CourseFileItem[] {
  return items(file).filter(
    (item) =>
      item.type === TrackItemType.QUIZ &&
      Array.isArray((item.content as any)?.questions) &&
      (item.content as any).questions.length > 0,
  );
}

/** Micro-skill family of a code: `MS-02.A1` and `MS-02` are both `MS-02`. */
const family = (code: string) =>
  String(code ?? '')
    .trim()
    .toUpperCase()
    .split('.')[0];

/**
 * Check 5. For each Lab roleplay in the course: it is in the catalog, it can
 * be played now, it speaks English (courses are written in English and
 * translated later), and it practises at least one of the skills the item
 * names. Classic roleplays carry no skills to compare, so only check 1 (they
 * exist and are published) applies to them. `catalog` null: the Lab could not
 * be read, so the check is not run rather than failed.
 */
export function checkRoleplayFit(
  file: CourseFile,
  catalog: Map<string, LabRoleplayFacts> | null,
): CourseCheckResult {
  const base = { id: 5, name: 'Roleplay fit', blocking: true };
  const lab = items(file).filter(
    (item) =>
      item.type === TrackItemType.ROLEPLAY &&
      item.roleplay &&
      'lab' in item.roleplay,
  );
  if (!lab.length) {
    return {
      ...base,
      status: 'pass',
      problems: [],
      note: 'No Lab roleplays to check',
    };
  }
  if (!catalog) {
    return {
      ...base,
      status: 'not_run',
      problems: [],
      note: 'The Roleplay Lab catalog could not be read; run the checks again later',
    };
  }
  const problems: string[] = [];
  for (const item of lab) {
    const code = String((item.roleplay as { lab: string }).lab).toUpperCase();
    const facts = catalog.get(code);
    if (!facts) {
      problems.push(`${item.key}: ${code} is not in the Roleplay Lab catalog`);
      continue;
    }
    if (!facts.playable) {
      problems.push(
        `${item.key}: ${code} cannot be played now (its release gate is not met)`,
      );
    }
    if (
      facts.languages.length &&
      !facts.languages.some((l) => l.toLowerCase().startsWith('en'))
    ) {
      problems.push(`${item.key}: ${code} does not speak English`);
    }
    const wanted = (item.lab?.skills ?? []).map(family).filter(Boolean);
    const trains = new Set(facts.focusSkills.map(family));
    if (wanted.length && trains.size && !wanted.some((s) => trains.has(s))) {
      problems.push(
        `${item.key}: ${code} practises ${[...trains].join(', ')}, not ${wanted.join(', ')}`,
      );
    }
  }
  return {
    ...base,
    status: problems.length ? 'fail' : 'pass',
    problems,
    note: 'Difficulty is not checked: the Lab has no difficulty field yet',
  };
}

/** Check 4 from the blind solver's disputes. */
export function answerKeyResult(
  disputes: { itemKey: string; dispute: AnswerKeyDispute }[],
  quizzes: number,
): CourseCheckResult {
  return {
    id: 4,
    name: 'Answer keys',
    blocking: true,
    status: disputes.length ? 'fail' : 'pass',
    problems: disputes.map(
      ({ itemKey, dispute: d }) =>
        `${itemKey} Q${d.number}: ${
          d.ambiguous
            ? 'more than one answer fits'
            : `keyed "${d.keyed}", a blind solver chose "${d.answered}"`
        }${d.reason ? ` (${d.reason})` : ''}`,
    ),
    note: `${quizzes} quiz${quizzes === 1 ? '' : 'zes'} answered blind`,
  };
}

/** Check 9 from the reviewer's findings: report only, for the person. */
export function designReviewResult(
  findings: CourseReviewFinding[],
): CourseCheckResult {
  const fixes = findings.filter((f) => f.severity === 'fix');
  return {
    id: 9,
    name: 'Design review',
    blocking: false,
    // Report-only: "fail" marks findings worth fixing; it never blocks.
    status: fixes.length ? 'fail' : 'pass',
    problems: findings.map(
      (f) =>
        `${f.severity === 'fix' ? 'Fix' : 'Consider'}${f.itemId ? ` (${f.itemId})` : ''}: ${f.note}`,
    ),
    note: findings.length
      ? `${fixes.length} to fix, ${findings.length - fixes.length} to consider`
      : 'The reviewer found nothing to change',
  };
}

/** "2 to fix, 1 to consider", from a review's stored findings. */
const reviewCounts = (nine: CourseCheckResult): string => {
  const fixes = nine.problems.filter((p) => p.startsWith('Fix')).length;
  return nine.problems.length
    ? `${fixes} to fix, ${nine.problems.length - fixes} to consider`
    : 'the reviewer found nothing to change';
};

/** The note check 9 carries once the file has changed since its one review. */
export const REVIEWED_EARLIER =
  'From the one design review, on an earlier version of the file';

/**
 * The builder's report: the code report, check 5, check 4 carried over from
 * `previous` when it read this same file, and check 9 carried over whatever
 * the file is now. A course with quizzes is not ready until check 4 passed on
 * this version of the file.
 *
 * Check 9 is different on purpose. The reviewer finds something new on every
 * read, so a review that had to be fresh for the current file never ends: the
 * builder fixes, the fix makes the review stale, and it reviews again. The
 * review runs once per build (`reviewedFileHash` records that it did, and on
 * which version) and its findings stay on the report for the person.
 */
export function builderReport(
  code: CourseCheckReport,
  file: CourseFile,
  previous: CourseCheckReport | null | undefined,
  roleplayFit: CourseCheckResult,
  fresh: CourseCheckResult[] = [],
): CourseCheckReport {
  const hash = fileHash(file);
  const kept =
    previous?.fileHash === hash
      ? (previous.checks ?? []).filter((c) => c.id === 4)
      : [];
  const reviewedNow = fresh.some((c) => c.id === 9);
  const reviewedFileHash = reviewedNow ? hash : previous?.reviewedFileHash;
  const earlierReview =
    !reviewedNow && reviewedFileHash
      ? (previous?.checks ?? []).find((c) => c.id === 9)
      : undefined;
  const byId = new Map<number, CourseCheckResult>();
  for (const c of code.checks) byId.set(c.id, c);
  byId.set(5, roleplayFit);
  for (const c of [...kept, ...fresh]) byId.set(c.id, c);
  if (earlierReview) {
    byId.set(9, {
      ...earlierReview,
      note:
        reviewedFileHash === hash
          ? earlierReview.note
          : `${REVIEWED_EARLIER}: ${reviewCounts(earlierReview)}`,
    });
  }

  const quizzes = keyedQuizzes(file).length;
  const four = byId.get(4);
  if (quizzes && (!four || four.status === 'not_run')) {
    byId.set(4, {
      id: 4,
      name: 'Answer keys',
      blocking: true,
      status: 'fail',
      problems: [
        'Not checked on this version of the file: call check_answer_keys',
      ],
    });
  } else if (!quizzes && (!four || four.status === 'not_run')) {
    byId.set(4, {
      id: 4,
      name: 'Answer keys',
      blocking: true,
      status: 'pass',
      problems: [],
      note: 'No quizzes with answer keys',
    });
  }
  const nine = byId.get(9);
  if (nine && nine.status === 'not_run') {
    byId.set(9, {
      ...nine,
      note: 'Not run yet: call review_course once, when the content is final',
    });
  }

  const checks = [...byId.values()].sort((a, b) => a.id - b.id);
  return {
    ready: !checks.some((c) => c.blocking && c.status === 'fail'),
    estimatedMinutes: code.estimatedMinutes,
    checks,
    fileHash: hash,
    ...(reviewedFileHash ? { reviewedFileHash } : {}),
  };
}

const ARTICLE_CHARS = 6_000;
const text = (html: unknown, max: number) =>
  String(html ?? '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);

/**
 * The course for the reviewer: its outline with every item's own words,
 * articles capped, quizzes with their keys (marked `*`), keyed by item key so
 * a finding can name the item.
 */
export function courseFileDigest(file: CourseFile): string {
  const lines: string[] = [
    `COURSE: ${file.title}`,
    `DESCRIPTION: ${text(file.description, 2_000)}`,
    `TIME BUDGET: ${file.lab?.timeBudgetMinutes ?? file.estimatedDurationMinutes ?? '?'} min`,
  ];
  if (file.lab?.skills?.length) {
    lines.push(
      `SKILLS: ${file.lab.skills.map((s) => `${s.code}${s.target ? ` (${s.target})` : ''}`).join(', ')}`,
    );
  }
  (file.sections ?? []).forEach((section, si) => {
    lines.push(`\n## Section ${si + 1}: ${section.title}`);
    for (const item of section.items ?? []) {
      const content = (item.content ?? {}) as any;
      const rule = item.completionCriteria
        ? ` rule=${JSON.stringify(item.completionCriteria)}`
        : '';
      const purpose = item.lab?.purpose ? ` purpose=${item.lab.purpose}` : '';
      lines.push(
        `\n### [${item.key}] ${item.type} — ${item.title}${purpose}${rule}`,
      );
      switch (item.type) {
        case TrackItemType.ARTICLE: {
          const full = text(content.html, 100_000);
          lines.push(
            full.length > ARTICLE_CHARS
              ? `${full.slice(0, ARTICLE_CHARS)} [excerpt: the article continues; not a defect]`
              : full,
          );
          break;
        }
        case TrackItemType.QUIZ:
          for (const q of (content.questions ?? []).slice(0, 20)) {
            lines.push(`- (${q.type}) ${q.prompt ?? q.template ?? ''}`);
            const options = q.options ?? [];
            if (options.length) {
              const keyed = new Set(q.correctOptionIds ?? []);
              lines.push(
                `  options: ${options.map((o: any) => `${keyed.has(o.id) || o.correct ? '*' : ''}${o.text}`).join(' | ')}`,
              );
            }
            if (q.correctAnswer !== undefined)
              lines.push(`  answer: ${q.correctAnswer}`);
          }
          break;
        case TrackItemType.JOURNAL:
          for (const p of content.prompts ?? []) lines.push(`- ${p.prompt}`);
          break;
        case TrackItemType.ROLEPLAY: {
          const ref = item.roleplay as any;
          lines.push(
            `roleplay: ${ref?.lab ? `Lab ${ref.lab}` : (ref?.title ?? '?')}`,
          );
          if (item.description) lines.push(text(item.description, 600));
          break;
        }
        default:
          if (item.description) lines.push(text(item.description, 600));
      }
    }
  });
  return lines.join('\n');
}
