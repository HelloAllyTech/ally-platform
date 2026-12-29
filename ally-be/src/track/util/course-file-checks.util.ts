import { TRACK_REQUIRED_FIELDS_FOR_PUBLISH } from '../constants/track.constant';
import { estimateMinutes } from 'src/guide/conductor/course-spine';
import { TrackItemType } from '../type/track.type';
import {
  CourseCheckResult,
  CourseFile,
  CourseFileItem,
} from '../type/course-file.type';

/**
 * Course Lab's code checks (plan: "Checks" 2, 3, 6 and 7). Pure: they read the
 * file and nothing else, so the builder can run them as often as it likes and
 * always gets the same answer. Check 1 (loads cleanly) needs the database and
 * lives in TrackCourseFileService.
 */

/**
 * How far the course may run from its time budget, by the guide's estimate.
 * Running over costs learners time, so the margin there is tight; and the
 * estimate already pads for novices (NOVICE_FACTOR 1.5). Running a little
 * short does no harm, so under is looser; far short means content is missing.
 */
export const LENGTH_OVER_TOLERANCE = 0.2;
export const LENGTH_UNDER_TOLERANCE = 0.3;

/** A graded quiz's pass mark must sit inside this band (percent). */
export const QUIZ_PASS_MIN = 50;
export const QUIZ_PASS_MAX = 90;

/** Words that make a course need content notes and a clinical sign-off. */
const SENSITIVE =
  /\b(suicid\w*|self[- ]?harm\w*|kill(?:ing)? (?:myself|himself|herself|themselves)|overdos\w*|sexual (?:abuse|assault|violence)|rape)\b/i;

const items = (file: CourseFile): CourseFileItem[] =>
  file.sections.flatMap((section) => section.items);

const count = (value: unknown): number | undefined =>
  Array.isArray(value) ? value.length : undefined;

/** The guide's own minutes estimate for one item, from its file content. */
export function itemMinutes(item: CourseFileItem): number {
  const content = (item.content ?? {}) as Record<string, any>;
  return estimateMinutes({
    type: item.type,
    completionCriteria: item.completionCriteria ?? null,
    contentMeta: {
      durationSeconds: content.durationSeconds,
      interjectionCount: count(content.interjections),
      questionCount: count(content.questions),
      promptCount: count(content.prompts),
      itemCount: count(content.items),
    },
  } as any);
}

/** Check 2: every skill is taught, practised and checked. */
export function checkSkillCoverage(file: CourseFile): CourseCheckResult {
  const base = { id: 2, name: 'Outline covers every skill', blocking: true };
  const skills = file.lab?.skills ?? [];
  if (skills.length === 0) {
    return {
      ...base,
      status: 'not_run',
      problems: [],
      note: 'Add lab.skills (and lab.purpose/skills on items) to run it.',
    };
  }
  const problems: string[] = [];
  const known = new Set(skills.map((s) => s.code));
  for (const item of items(file)) {
    for (const code of item.lab?.skills ?? []) {
      if (!known.has(code)) {
        problems.push(
          `${item.key} works on ${code}, which lab.skills doesn't list`,
        );
      }
    }
  }
  for (const { code } of skills) {
    const using = items(file).filter((i) => i.lab?.skills?.includes(code));
    const has = (purpose: string) =>
      using.some((i) => i.lab?.purpose === purpose);
    const missing = ['teach', 'practise', 'check'].filter((p) => !has(p));
    if (missing.length > 0) {
      problems.push(`${code} has nothing to ${missing.join(', ')} it`);
    }
  }
  return { ...base, status: problems.length ? 'fail' : 'pass', problems };
}

/** Check 3: the course fits its time budget, by the guide's estimate. */
export function checkLength(file: CourseFile): {
  result: CourseCheckResult;
  minutes: number;
} {
  const base = { id: 3, name: 'Length fits', blocking: true };
  const minutes = items(file).reduce((sum, item) => sum + itemMinutes(item), 0);
  const budget =
    file.lab?.timeBudgetMinutes ?? file.estimatedDurationMinutes ?? null;
  if (!budget) {
    return {
      minutes,
      result: {
        ...base,
        status: 'fail',
        problems: [
          'No time budget: set lab.timeBudgetMinutes or estimatedDurationMinutes',
        ],
      },
    };
  }
  const low = Math.floor(budget * (1 - LENGTH_UNDER_TOLERANCE));
  const high = Math.ceil(budget * (1 + LENGTH_OVER_TOLERANCE));
  const fits = minutes >= low && minutes <= high;
  return {
    minutes,
    result: {
      ...base,
      status: fits ? 'pass' : 'fail',
      problems: fits
        ? []
        : [
            minutes > high
              ? `About ${minutes} min by the guide's estimate: over the ${budget} min budget (up to ${high} allowed)`
              : `About ${minutes} min by the guide's estimate: well under the ${budget} min budget (at least ${low} expected)`,
          ],
    },
  };
}

/** Check 6: pass marks a strong learner can reach and a weak one can miss. */
export function checkPassMarks(file: CourseFile): CourseCheckResult {
  const base = { id: 6, name: 'Pass marks make sense', blocking: true };
  const problems: string[] = [];
  for (const item of items(file)) {
    const criteria = (item.completionCriteria ?? {}) as Record<string, any>;
    const content = (item.content ?? {}) as Record<string, any>;
    if (item.type === TrackItemType.QUIZ) {
      const pass = content.settings?.passScore ?? criteria.passScore;
      if (typeof pass === 'number' && pass > 0) {
        if (pass < QUIZ_PASS_MIN || pass > QUIZ_PASS_MAX) {
          problems.push(
            `${item.key}: quiz pass mark ${pass}% is outside ${QUIZ_PASS_MIN}–${QUIZ_PASS_MAX}%`,
          );
        }
        if ((count(content.questions) ?? 0) < 3) {
          problems.push(
            `${item.key}: a graded quiz needs at least 3 questions`,
          );
        }
      }
    }
    // A roleplay that uses states takes its pass mark from them on save (a
    // points scale); only a mark the trainer typed is theirs to get wrong.
    if (
      item.type === TrackItemType.ROLEPLAY &&
      criteria.passFromStates === false &&
      !criteria.assessmentMode
    ) {
      const min = criteria.minScore;
      if (typeof min === 'number' && (min < 0 || min > 100)) {
        problems.push(
          `${item.key}: roleplay pass score ${min} is outside 0–100`,
        );
      }
    }
  }
  return { ...base, status: problems.length ? 'fail' : 'pass', problems };
}

/** Every piece of text a learner reads, flattened, for the safety scan. */
function courseText(file: CourseFile): string {
  const parts: string[] = [file.title, file.description ?? ''];
  const walk = (value: unknown) => {
    if (typeof value === 'string') parts.push(value);
    else if (Array.isArray(value)) value.forEach(walk);
    else if (value && typeof value === 'object')
      Object.values(value).forEach(walk);
  };
  for (const section of file.sections) {
    parts.push(section.title, section.description ?? '');
    for (const item of section.items) {
      parts.push(item.title, item.description ?? '');
      walk(item.content);
    }
  }
  return parts.join('\n');
}

const hasSignOff = (file: CourseFile): boolean => {
  const signOff = file.lab?.clinicalSignOff;
  return Boolean(signOff?.by && signOff?.on);
};

/**
 * Check 7: sensitive courses carry a content note. The clinical sign-off they
 * also need is a person's to give, so it is listed under check 10 (what
 * publishing still needs) rather than here: a blocking check that only a
 * person can clear would stop the builder from ever loading the draft the
 * clinician is meant to review.
 */
export function checkSafety(file: CourseFile): CourseCheckResult {
  const base = { id: 7, name: 'Safety', blocking: true };
  const match = SENSITIVE.exec(courseText(file));
  if (!match) {
    return {
      ...base,
      status: 'pass',
      problems: [],
      note: 'No sensitive topics found',
    };
  }
  const problems: string[] = [];
  // Warning names come from the roleplays' own trigger warnings; the note is
  // the course's one line about everything else it covers.
  const note = file.landingPage?.contentNotes?.extraNote?.trim();
  if (!note) {
    problems.push(
      `Mentions "${match[0]}" but has no content note (landingPage.contentNotes.extraNote)`,
    );
  }
  return {
    ...base,
    status: problems.length ? 'fail' : 'pass',
    problems,
    note: hasSignOff(file)
      ? `Sensitive topic found: "${match[0]}"`
      : `Sensitive topic found: "${match[0]}"; needs a clinical sign-off before publishing`,
  };
}

/** The checks that need a model or a person; listed so the report is whole. */
/**
 * Check 10, report only: what publishing still needs, by the course builder's
 * own publish rule (TRACK_REQUIRED_FIELDS_FOR_PUBLISH), plus the clinical
 * sign-off a sensitive course needs. A file is loaded and reviewed without a
 * cover or a sign-off; a person adds both before it goes out.
 */
export function checkPublishReady(file: CourseFile): CourseCheckResult {
  const base = { id: 10, name: 'Ready to publish', blocking: false };
  const missing: Record<string, string> = {
    title: 'a title',
    description: 'a description',
    coverImageUrl: 'a cover image (pick or generate one in the course builder)',
  };
  const problems = TRACK_REQUIRED_FIELDS_FOR_PUBLISH.filter((field) => {
    const value = (file as unknown as Record<string, unknown>)[field];
    return typeof value !== 'string' || !value.trim();
  }).map((field) => `Needs ${missing[field] ?? field}`);
  const sensitive = SENSITIVE.exec(courseText(file));
  if (sensitive && !hasSignOff(file)) {
    problems.push(
      `Needs a clinical sign-off (lab.clinicalSignOff: who and when): it covers "${sensitive[0]}"`,
    );
  }
  return { ...base, status: problems.length ? 'fail' : 'pass', problems };
}

export const LATER_CHECKS: CourseCheckResult[] = [
  {
    id: 4,
    name: 'Answer keys',
    status: 'not_run',
    blocking: true,
    problems: [],
    note: 'Phase 2: blind answer-key check',
  },
  {
    id: 5,
    name: 'Roleplay fit',
    status: 'not_run',
    blocking: true,
    problems: [],
    note: 'Phase 2: skills, difficulty and languages from the Lab library',
  },
  {
    id: 8,
    name: 'Strong vs weak learner',
    status: 'not_run',
    blocking: false,
    problems: [],
    note: 'Phase 3: simulated learners, report only',
  },
  {
    id: 9,
    name: 'Design review',
    status: 'not_run',
    blocking: false,
    problems: [],
    note: 'Phase 2: reviewer model',
  },
];
