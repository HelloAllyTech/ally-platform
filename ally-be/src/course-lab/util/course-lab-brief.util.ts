import type { CourseBrief } from 'src/course-copilot/type/course-copilot.type';

/**
 * The Build tab's brief form (plan: "People" — learners, outcomes, skills,
 * time, languages). The form's fields are written into the brief as labelled
 * lines, so a build stores one brief text and the builder reads it as it is;
 * `courseBriefOf` reads the labels back for the checks that take a Course
 * Pilot brief (answer keys, design review).
 */
export interface CourseLabBriefFields {
  /** Who the course is for. */
  learners?: string;
  /** What they should be able to do afterwards. */
  outcomes?: string;
  /** Skills or competencies, comma-separated. */
  skills?: string;
  /** Minutes the course should take. */
  minutes?: number;
  /** Languages it will be offered in (written in English, translated later). */
  languages?: string;
  /** Anything else: partner material, tone, must-haves. */
  notes?: string;
}

const LABELS: [keyof CourseLabBriefFields, string][] = [
  ['learners', 'Learners'],
  ['outcomes', 'Outcomes'],
  ['skills', 'Skills'],
  ['minutes', 'Time'],
  ['languages', 'Languages'],
];

const clean = (value: unknown) =>
  String(value ?? '')
    .replace(/\s+/g, ' ')
    .trim();

/** The brief text from the form: labelled lines, then any notes. */
export function composeBrief(fields: CourseLabBriefFields): string {
  const lines: string[] = [];
  for (const [key, label] of LABELS) {
    const raw = fields[key];
    if (key === 'minutes') {
      const n = Number(raw);
      if (Number.isFinite(n) && n > 0) lines.push(`${label}: ${n} minutes`);
      continue;
    }
    const value = clean(raw);
    if (value) lines.push(`${label}: ${value}`);
  }
  const notes = String(fields.notes ?? '').trim();
  return [...lines, ...(notes ? ['', notes] : [])].join('\n').trim();
}

/** The labelled lines of a brief, read back as a Course Pilot brief. */
export function courseBriefOf(brief: string): CourseBrief {
  const read = (label: string) => {
    const match = new RegExp(`^${label}:\\s*(.+)$`, 'im').exec(brief ?? '');
    return match ? match[1].trim() : undefined;
  };
  const out: CourseBrief = { seed: (brief ?? '').slice(0, 4_000) };
  const learners = read('Learners');
  if (learners) out.audience = { who: learners };
  const outcomes = read('Outcomes');
  if (outcomes) out.outcomes = { terminal: outcomes };
  const skills = read('Skills');
  if (skills) {
    out.competencyNames = skills
      .split(/[,;]/)
      .map((s) => s.trim())
      .filter(Boolean);
  }
  const minutes = Number(/(\d+)/.exec(read('Time') ?? '')?.[1]);
  if (Number.isFinite(minutes) && minutes > 0) {
    out.shape = { durationMinutes: minutes };
  }
  return out;
}
