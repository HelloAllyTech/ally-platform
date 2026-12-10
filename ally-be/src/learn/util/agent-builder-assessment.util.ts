/**
 * Roleplay Pilot phase 2, the Assessment Designer: the approved plan's pass criteria and moments
 * become scored behaviour rows, and the event library's matching events are attached. The model
 * proposes; this file holds the rules in code: names matched to the competency's library, scores
 * in range and signed by category, at least one should-do and one should-not-do, at most 10 rows
 * (the scenario's limit), and only events that exist.
 */

export type AssessmentCategory = 'SHOULD_DO' | 'SHOULD_NOT_DO';

/** The scenario accepts at most this many behaviour rows (MAX_BEHAVIOR_INSTRUCTIONS_COUNT). */
export const MAX_ASSESSMENT_BEHAVIOURS = 10;
export const MAX_ASSESSMENT_EVENTS = 5;
const MAX_BEHAVIOUR_NAME = 120;
const SCORE_MIN = 5;
const SCORE_MAX = 20;
const SCORE_DEFAULT = 10;

export interface AssessmentLibrary {
  helpful: { id: string; name: string }[];
  unhelpful: { id: string; name: string }[];
}

export interface AssessmentLibraryEvent {
  id: string;
  name: string;
  description?: string | null;
}

/** A behaviour as designed, before new names get library ids. */
export interface AssessmentBehaviourDraft {
  name: string;
  category: AssessmentCategory;
  score: number;
  moment: string;
  /** Set when the name is already in the competency's library. */
  libraryId?: string;
}

export interface AssessmentDesign {
  behaviours: AssessmentBehaviourDraft[];
  events: { id: string; name: string; reason: string }[];
}

/** The assessment field's value: every behaviour has a library id. */
export interface AgentBuilderAssessment {
  behaviours: {
    id: string;
    name: string;
    category: AssessmentCategory;
    score: number;
    moment: string;
    /** Not in the competency's library before this build. */
    created: boolean;
  }[];
  events: { id: string; name: string; reason: string }[];
  /** The created behaviours were added to the competency's library. */
  linkedToCompetency: boolean;
}

const text = (v: unknown): string =>
  typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : '';

const asObject = (raw: unknown): Record<string, unknown> => {
  if (typeof raw === 'string') {
    const body = raw
      .trim()
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/```$/, '');
    try {
      return asObject(JSON.parse(body));
    } catch {
      return {};
    }
  }
  return raw && typeof raw === 'object' && !Array.isArray(raw)
    ? (raw as Record<string, unknown>)
    : {};
};

/** In range and signed for its category: should-do 5..20, should-not-do -20..-5. */
export function assessmentScore(
  value: unknown,
  category: AssessmentCategory,
): number {
  const n = Math.round(Math.abs(Number(value)));
  const size =
    Number.isFinite(n) && n > 0
      ? Math.min(SCORE_MAX, Math.max(SCORE_MIN, n))
      : SCORE_DEFAULT;
  return category === 'SHOULD_DO' ? size : -size;
}

/** The model's answer, held to the rules: library names matched, scores signed, limits kept. */
export function parseAssessmentDesign(
  raw: unknown,
  library: AssessmentLibrary,
  libraryEvents: AssessmentLibraryEvent[],
): AssessmentDesign {
  const answer = asObject(raw);
  const byName = new Map<string, string>();
  for (const b of [...library.helpful, ...library.unhelpful]) {
    byName.set(b.name.trim().toLowerCase(), b.id);
  }
  const seen = new Set<string>();
  const read = (list: unknown, category: AssessmentCategory) =>
    (Array.isArray(list) ? list : []).flatMap(
      (item): AssessmentBehaviourDraft[] => {
        const entry = asObject(item);
        const name = text(entry.behaviour ?? entry.name).slice(
          0,
          MAX_BEHAVIOUR_NAME,
        );
        const key = name.toLowerCase();
        if (!name || seen.has(key)) return [];
        seen.add(key);
        return [
          {
            name,
            category,
            score: assessmentScore(entry.score, category),
            moment: text(entry.moment),
            ...(byName.has(key) ? { libraryId: byName.get(key) } : {}),
          },
        ];
      },
    );
  const doing = read(answer.shouldDo, 'SHOULD_DO');
  const avoiding = read(answer.shouldNotDo, 'SHOULD_NOT_DO');
  // At most 10 in all, keeping at least one of each kind when there is one.
  const keepAvoiding = Math.min(
    avoiding.length,
    Math.max(avoiding.length ? 1 : 0, MAX_ASSESSMENT_BEHAVIOURS - doing.length),
  );
  const keepDoing = Math.min(
    doing.length,
    MAX_ASSESSMENT_BEHAVIOURS - keepAvoiding,
  );

  const known = new Map(libraryEvents.map((e) => [e.id, e]));
  const picked = new Set<string>();
  const events = (Array.isArray(answer.events) ? answer.events : [])
    .map(asObject)
    .flatMap((entry) => {
      const id = text(entry.id);
      const event = known.get(id);
      if (!event || picked.has(id)) return [];
      picked.add(id);
      return [{ id, name: event.name, reason: text(entry.reason) }];
    })
    .slice(0, MAX_ASSESSMENT_EVENTS);

  return {
    behaviours: [
      ...doing.slice(0, keepDoing),
      ...avoiding.slice(0, keepAvoiding),
    ],
    events,
  };
}

/** What is wrong with a design, in words a trainer can read; empty when it is complete. */
export function checkAssessmentDesign(
  design: AssessmentDesign,
  momentCount: number,
): string[] {
  const problems: string[] = [];
  const count = (c: AssessmentCategory) =>
    design.behaviours.filter((b) => b.category === c).length;
  if (!count('SHOULD_DO')) problems.push('no should-do behaviour');
  if (!count('SHOULD_NOT_DO')) problems.push('no should-not-do behaviour');
  if (momentCount > 0) {
    const loose = design.behaviours.filter((b) => !b.moment).length;
    if (loose) {
      problems.push(
        `${loose} behaviour${loose === 1 ? ' is' : 's are'} not tied to a moment`,
      );
    }
  }
  return problems;
}

export interface AssessmentPlanInputs {
  passCriteria?: { helpful?: string[]; unhelpful?: string[] };
  learningMoments?: {
    opening: string;
    targetBehaviour?: string;
    temptation?: string;
    state?: string;
  }[];
  /** Moments as text, for a plan without structured ones. */
  moments?: string[];
  temptations?: string[];
}

/** The prompt's plan variables, as readable lines. */
export function assessmentPromptInputs(
  plan: AssessmentPlanInputs,
  library: AssessmentLibrary,
  libraryEvents: AssessmentLibraryEvent[],
): Record<
  'passCriteria' | 'learningMoments' | 'libraryBehaviours' | 'libraryEvents',
  string
> {
  const lines = (label: string, items?: string[]) =>
    (items ?? [])
      .map(text)
      .filter(Boolean)
      .map((item) => `- ${label}: ${item}`);
  const structured = (plan.learningMoments ?? []).filter((m) =>
    text(m.opening),
  );
  const moments = structured.length
    ? structured.map(
        (m) =>
          `- "${text(m.opening)}" | calls for: ${text(m.targetBehaviour) || '-'} | ` +
          `tempts: ${text(m.temptation) || '-'} | state: ${text(m.state) || '-'}`,
      )
    : [
        ...lines('moment', plan.moments),
        ...lines('temptation', plan.temptations),
      ];
  return {
    passCriteria:
      [
        ...lines('helpful', plan.passCriteria?.helpful),
        ...lines('unhelpful', plan.passCriteria?.unhelpful),
      ].join('\n') || '(none given: derive them from the moments)',
    learningMoments: moments.join('\n') || '(none)',
    libraryBehaviours:
      [
        ...library.helpful.map((b) => `HELPFUL | ${b.name}`),
        ...library.unhelpful.map((b) => `UNHELPFUL | ${b.name}`),
      ].join('\n') || '(empty)',
    libraryEvents:
      libraryEvents
        .map(
          (e) =>
            `${e.id} | ${text(e.name)} | ${text(e.description ?? '').slice(0, 200) || '-'}`,
        )
        .join('\n') || '(empty)',
  };
}

/** How many moments the plan has (structured, else as text). */
export function assessmentMomentCount(plan: AssessmentPlanInputs): number {
  const structured = (plan.learningMoments ?? []).filter((m) =>
    text(m.opening),
  ).length;
  return structured || (plan.moments ?? []).filter((m) => text(m)).length;
}
