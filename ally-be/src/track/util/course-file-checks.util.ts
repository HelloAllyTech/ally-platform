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

/** How far the course may run from its time budget either way. */
export const LENGTH_TOLERANCE = 0.1;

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
  const low = Math.floor(budget * (1 - LENGTH_TOLERANCE));
  const high = Math.ceil(budget * (1 + LENGTH_TOLERANCE));
  const fits = minutes >= low && minutes <= high;
  return {
    minutes,
    result: {
      ...base,
      status: fits ? 'pass' : 'fail',
      problems: fits
        ? []
        : [
            `About ${minutes} min by the guide's estimate; the budget is ${budget} min (${low}–${high} allowed)`,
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

/** Check 7: sensitive courses carry content notes and a clinical sign-off. */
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
  const signOff = file.lab?.clinicalSignOff;
  if (!signOff?.by || !signOff?.on) {
    problems.push('Sensitive content needs lab.clinicalSignOff (who and when)');
  }
  return {
    ...base,
    status: problems.length ? 'fail' : 'pass',
    problems,
    note: `Sensitive topic found: "${match[0]}"`,
  };
}

/** The checks that need a model or a person; listed so the report is whole. */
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
