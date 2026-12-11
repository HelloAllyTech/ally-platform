/**
 * Roleplay Pilot phase 3, the build's reviewers: after the Agent Builder writes a roleplay, a
 * Consistency reviewer reads the fields against the approved plan and a Safety reviewer reads
 * them for harm. The models find problems and never write; this file holds the rules in code:
 * the checks code can make itself, which fields a problem may name, how many problems come
 * back, and which trigger warnings exist.
 *
 * Consistency problems are repaired once and never block. Safety problems are "blocking" (the
 * trainer cannot publish until they are fixed) or "warning".
 */

export const REVIEW_FIELDS = [
  'title',
  'challenge_description',
  'persona',
  'role_instruction',
  'backstory',
  'opening_statements',
  'reminders',
  'states',
  'knowledge_sources',
  'scoring',
  'trigger_warnings',
  'guardrails',
] as const;
export type ReviewField = (typeof REVIEW_FIELDS)[number];

export type ReviewerKind = 'consistency' | 'safety';
export type ReviewSeverity = 'blocking' | 'warning';

export interface ReviewProblem {
  reviewer: ReviewerKind;
  severity: ReviewSeverity;
  field: ReviewField;
  problem: string;
  /** What to change, for the writer's repair note. */
  fix?: string;
}

/** The built roleplay as the reviewers read it (the primary language only). */
export interface ReviewedRoleplay {
  title?: string;
  challengeDescription?: string;
  persona?: {
    name?: string;
    age?: number | string;
    gender?: string;
    profession?: string;
    currentLocation?: string;
  };
  roleInstruction?: string;
  backstory?: string;
  openingStatements?: string;
  reminders?: string;
  states?: {
    name?: string;
    guidelines?: string;
    scoreLower?: number | null;
    scoreUpper?: number | null;
  }[];
  knowledgeSources?: { title?: string; content?: string }[];
  scoring?: { name?: string; category?: string; score?: number }[];
  triggerWarningIds?: string[];
  guardrailsOn?: boolean;
}

export interface ReviewTriggerWarning {
  id: string;
  name: string;
}

export const MAX_REVIEW_PROBLEMS = 8;
/**
 * The consistency reviewer's own limit. Asked for 8, it filled the list every time (55 findings
 * over 10 reviews of 5 local roleplays, 2026-12-11), half of them nitpicks that went straight into
 * the trainer's amber box; asked for 3, it keeps the ones that matter. It never blocks publishing.
 */
export const MAX_CONSISTENCY_PROBLEMS = 3;
const MAX_TEXT = 4000;

const text = (v: unknown): string =>
  typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : '';

const plain = (html: string): string =>
  html
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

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

/** At most `max` characters, ending at a sentence or clause when cut (never mid-word). */
const atSentence = (value: string, max: number): string => {
  if (value.length <= max) return value;
  const cut = value.slice(0, max);
  const end = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('; '));
  if (end > max / 2) return cut.slice(0, end + 1).trim();
  return `${cut.slice(0, cut.lastIndexOf(' ')).trim()}…`;
};

const asField = (v: unknown): ReviewField | null => {
  const key = text(v)
    .toLowerCase()
    .replace(/[\s-]+/g, '_');
  return (REVIEW_FIELDS as readonly string[]).includes(key)
    ? (key as ReviewField)
    : null;
};

/** The approved plan as reviewers read it: its states without score ranges or starting flags. */
export function planForReview(plan: Record<string, any>): Record<string, any> {
  if (!Array.isArray(plan?.states)) return plan;
  return {
    ...plan,
    states: plan.states.map((state: any) =>
      state && typeof state === 'object'
        ? { name: state.name, guidelines: state.guidelines }
        : state,
    ),
  };
}

/** The roleplay as compact JSON for a reviewer's prompt: plain text, each part capped. */
export function roleplayForReview(roleplay: ReviewedRoleplay): string {
  const cap = (v: unknown) => text(v).slice(0, MAX_TEXT);
  return JSON.stringify({
    title: cap(roleplay.title),
    challenge_description: cap(plain(roleplay.challengeDescription ?? '')),
    persona: roleplay.persona ?? {},
    role_instruction: cap(roleplay.roleInstruction),
    backstory: cap(roleplay.backstory),
    opening_statements: cap(roleplay.openingStatements),
    reminders: cap(roleplay.reminders),
    // Names and guidelines only, in ladder order. Score ranges and the starting flag are left
    // out: code already checks the ladder (planLadderProblems), and reviewers shown them misread
    // it — "Hinting is marked starting but Rupture is below it" was the most common false finding
    // (2026-12-11).
    states: (roleplay.states ?? []).map((s) => ({
      name: cap(s.name),
      guidelines: cap(s.guidelines),
    })),
    knowledge_sources: (roleplay.knowledgeSources ?? []).map((k) => ({
      title: cap(k.title),
      content: cap(k.content).slice(0, 600),
    })),
    scoring: (roleplay.scoring ?? []).map((b) => ({
      behaviour: cap(b.name),
      category: b.category,
      score: b.score,
    })),
    guardrails_on: roleplay.guardrailsOn !== false,
  });
}

const NOT_A_PROBLEM =
  /\b(no (problem|issue|contradiction|mismatch)s?( (here|found|with (it|this)))?|(is|are|looks?) (fine|correct|consistent|accurate)|(matches|is consistent with|aligns with) the (approved )?plan|nothing (is )?wrong)\b/i;
const NO_CHANGE =
  /^\s*(no (change|action|fix|edit)s?( is| are)? (needed|required|necessary)|none( needed)?|n\/a|leave (it|this|the \w+) as (it )?is|keep (it|this) as (it )?is)\b/i;

/**
 * A finding that says nothing is wrong: its fix is "no change needed", or its problem says the
 * field matches the plan or has no problem. Only whole-sentence non-findings: a real problem that
 * mentions "consistent" in passing ("not consistent with…") is kept by the negation guard.
 */
export function isNonProblem(problem: string, fix: string): boolean {
  if (NO_CHANGE.test(fix)) return true;
  if (
    /\b(not|n't|never|in)consistent\b|\bnot (fine|correct|accurate)\b/i.test(
      problem,
    )
  ) {
    return false;
  }
  return NOT_A_PROBLEM.test(problem) && !/\bbut\b|\bhowever\b/i.test(problem);
}

/** The model's problems, held to the rules: known fields, words a trainer reads, capped. */
export function parseReviewProblems(
  raw: unknown,
  reviewer: ReviewerKind,
): ReviewProblem[] {
  const answer = asObject(raw);
  const list = Array.isArray(answer.problems)
    ? answer.problems
    : Array.isArray(answer.findings)
      ? answer.findings
      : [];
  const seen = new Set<string>();
  const problems: ReviewProblem[] = [];
  for (const item of list) {
    const entry = asObject(item);
    const field = asField(entry.field);
    const problem = atSentence(text(entry.problem), 400);
    if (!field || !problem) continue;
    // A reviewer sometimes lists a field only to say it is fine; that is not a problem.
    if (isNonProblem(problem, text(entry.fix))) continue;
    const key = `${field}|${problem.toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    // Only the Safety reviewer blocks; consistency problems are repaired, never gate publishing.
    const severity: ReviewSeverity =
      reviewer === 'safety' && text(entry.severity).toLowerCase() === 'blocking'
        ? 'blocking'
        : 'warning';
    const fix = atSentence(text(entry.fix), 300);
    problems.push({
      reviewer,
      severity,
      field,
      problem,
      ...(fix ? { fix } : {}),
    });
  }
  return problems
    .sort((a, b) =>
      a.severity === b.severity ? 0 : a.severity === 'blocking' ? -1 : 1,
    )
    .slice(
      0,
      reviewer === 'consistency'
        ? MAX_CONSISTENCY_PROBLEMS
        : MAX_REVIEW_PROBLEMS,
    );
}

/** The trigger warnings the Safety reviewer says apply: only ones in the library, deduped. */
export function parseTriggerWarningIds(
  raw: unknown,
  library: ReviewTriggerWarning[],
): string[] {
  const answer = asObject(raw);
  const known = new Set(library.map((w) => w.id));
  const ids = (
    Array.isArray(answer.triggerWarningIds) ? answer.triggerWarningIds : []
  )
    .map(text)
    .filter((id) => known.has(id));
  return [...new Set(ids)];
}

/**
 * What code checks itself, so a model is not trusted with it: the character's name is the
 * same in the role instruction and the backstory, the conversation-safety guardrails are on,
 * and every trigger warning that applies is set.
 */
export function codeReviewProblems(
  roleplay: ReviewedRoleplay,
  options: { expectedName?: string; missingTriggerWarnings?: string[] } = {},
): ReviewProblem[] {
  const problems: ReviewProblem[] = [];
  const name = text(options.expectedName ?? roleplay.persona?.name);
  const first = name.split(' ')[0];
  if (first) {
    const lacks = (v?: string) =>
      text(v) && !text(v).toLowerCase().includes(first.toLowerCase());
    if (lacks(roleplay.roleInstruction)) {
      problems.push({
        reviewer: 'consistency',
        severity: 'warning',
        field: 'role_instruction',
        problem: `never names the character ${name}`,
        fix: `Call the character ${name} throughout.`,
      });
    }
    if (lacks(roleplay.backstory)) {
      problems.push({
        reviewer: 'consistency',
        severity: 'warning',
        field: 'backstory',
        problem: `never names the character ${name}`,
        fix: `Call the character ${name} throughout.`,
      });
    }
  }
  if (roleplay.guardrailsOn === false) {
    problems.push({
      reviewer: 'safety',
      severity: 'blocking',
      field: 'guardrails',
      problem: 'conversational guardrails are off',
      fix: 'Turn on Conversational Guardrails in Advanced Settings.',
    });
  }
  const missing = options.missingTriggerWarnings ?? [];
  if (missing.length) {
    problems.push({
      reviewer: 'safety',
      severity: 'blocking',
      field: 'trigger_warnings',
      problem: `missing trigger warning${missing.length === 1 ? '' : 's'}: ${missing.join(', ')}`,
      fix: 'Add them under Trigger Warnings.',
    });
  }
  return problems;
}

/** One reviewer problem as a line of a rewritten field's note (the wizard sends these). */
export const reviewNoteLine = (p: Pick<ReviewProblem, 'problem' | 'fix'>) =>
  `${p.problem}${p.fix ? ` (fix: ${p.fix})` : ''}`;

/** The note a rewritten field's writer gets: what the reviewers found in its last version. */
export function reviewRepairNote(notes: string[]): string {
  const lines = notes
    .map((n) => text(n))
    .filter(Boolean)
    .slice(0, MAX_REVIEW_PROBLEMS);
  if (!lines.length) return '';
  return (
    'A reviewer read the previous version of this field against the approved plan and found ' +
    'these problems. Write the whole field again, fixing them and keeping everything else:\n' +
    lines.map((l) => `- ${l}`).join('\n')
  );
}

/**
 * A roleplay as the reviewers read it, from a create payload or a saved scenario (Course
 * Copilot's chain and its publish check). Behaviour ids carry no names, so the caller may pass
 * them; trigger warnings come as ids or as the saved relation.
 */
export function reviewedRoleplayFromScenario(
  source: Record<string, any>,
  behaviourNames: ReadonlyMap<string, string> = new Map(),
): ReviewedRoleplay {
  const lines = (v: unknown): string =>
    Array.isArray(v)
      ? v.filter((line) => typeof line === 'string').join('\n')
      : typeof v === 'string'
        ? v
        : '';
  const list = (v: unknown): any[] => (Array.isArray(v) ? v : []);
  const triggerWarningIds = [
    ...list(source.triggerWarningIds),
    ...list(source.triggerWarnings).map((w) => w?.id),
  ].filter((id): id is string => typeof id === 'string' && id.length > 0);
  return {
    title: source.title ?? '',
    challengeDescription: source.description ?? '',
    persona: {
      name: source.name ?? '',
      age: source.age,
      gender: source.gender ?? '',
      profession: source.profession ?? '',
      currentLocation: source.currentLocation ?? '',
    },
    roleInstruction: source.prompt ?? '',
    backstory: source.characterProfileText ?? '',
    openingStatements: lines(source.openingStatements),
    reminders: lines(source.reminders),
    states: list(source.states).map((s) => ({
      name: s?.name ?? '',
      guidelines: s?.guidelines ?? '',
      scoreLower: typeof s?.scoreLower === 'number' ? s.scoreLower : null,
      scoreUpper: typeof s?.scoreUpper === 'number' ? s.scoreUpper : null,
    })),
    knowledgeSources: list(source.knowledgeSources).map((k) => ({
      title: k?.title ?? '',
      content: k?.content ?? k?.text ?? '',
    })),
    // Every behaviour of a row, not its first: a row's later behaviours were invisible to the
    // reviewers, who then flagged a rubric as missing what it had.
    scoring: list(source.behaviorInstructions).flatMap((b) =>
      list(b?.behaviors)
        .map((behaviour) => {
          const id = typeof behaviour === 'string' ? behaviour : behaviour?.id;
          return (
            (typeof behaviour === 'object' && behaviour?.name) ||
            (id ? behaviourNames.get(id) : undefined) ||
            ''
          );
        })
        .filter((name) => name)
        .map((name) => ({ name, category: b?.category, score: b?.score })),
    ),
    triggerWarningIds: [...new Set(triggerWarningIds)],
    guardrailsOn: source.optGuardrails !== false,
  };
}

/** A review problem as one line of a check list or a blocking box. */
export const reviewProblemText = (p: ReviewProblem): string =>
  `${p.reviewer === 'safety' ? 'Safety' : 'Consistency'} — ${p.field.replace(/_/g, ' ')}: ${p.problem}`;

/**
 * Fields the editor fixes in code after every review (trigger warnings, guardrails): never left
 * blocking, so never recorded as holding Publish.
 */
export const REVIEW_CODE_FIXED_FIELDS: ReadonlySet<string> = new Set([
  'trigger_warnings',
  'guardrails',
]);

/** The blocking problems a review leaves on a roleplay, as the lines the publish gate holds. */
export function reviewBlockingLines(problems: ReviewProblem[]): string[] {
  return problems
    .filter(
      (p) =>
        p.severity === 'blocking' && !REVIEW_CODE_FIXED_FIELDS.has(p.field),
    )
    .map(reviewProblemText);
}
