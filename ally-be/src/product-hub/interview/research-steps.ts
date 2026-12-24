import {
  HUB_CATALOG_TOOL,
  HUB_PROMPT_EDITS_TOOL,
  HUB_RECENT_CHANGES_TOOL,
  HUB_STRATEGY_OVERVIEW_TOOL,
  HUB_STRATEGY_READ_TOOL,
  HUB_WEB_PLAN_TOOL,
  HUB_WEB_RESULTS_TOOL,
} from './interview.constants';
import { factsLine } from './web-need.rules';

/**
 * Board I, research you can watch: one plain line per tool step a run takes, written by code from
 * the tool's name and the shape of its answer (counts, an `OPP-` style code, a Manual page title).
 * Never a model's words, never the idea's words, never a person: no PII or PHI can reach a line.
 * Stored on the run as `product_hub_interview_runs.researchSteps` and shown on the interview view.
 */

export type ResearchStepStatus = 'running' | 'done' | 'failed';

export interface ResearchStep {
  id: string;
  tool: string;
  /** False for a step that only notes what was found (not counted as a source looked at). */
  source: boolean;
  status: ResearchStepStatus;
  /** What was looked at: "Searched the Roadmap". */
  label: string;
  /** What it found: "1 similar idea (OPP-0038)". Null while running. */
  detail: string | null;
  at: string;
  endedAt?: string | null;
}

/** Steps kept per run: a run makes far fewer calls; this only bounds a runaway. */
export const RESEARCH_STEPS_MAX = 60;

interface StepWords {
  /** While it runs: "Searching the Roadmap". */
  doing: string;
  /** Once done: "Searched the Roadmap". */
  done: string | ((out: Record<string, unknown>) => string);
  /** "Couldn't reach <what>". */
  what: string;
  /** Counted as a source ("Looked at N sources"). */
  source?: boolean;
  /** The found part, from the answer's shape. */
  found(out: Record<string, unknown>): string | null;
}

const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const num = (v: unknown): number | null =>
  typeof v === 'number' && Number.isFinite(v) ? v : null;
const plural = (n: number, one: string, many: string) =>
  `${n} ${n === 1 ? one : many}`;
const NOTHING = 'nothing found';

type Item = { title?: unknown; sourceRef?: unknown };
const items = (out: Record<string, unknown>): Item[] =>
  arr(out.items).filter((i): i is Item => !!i && typeof i === 'object');
const refsOf = (out: Record<string, unknown>, prefix: string) =>
  items(out)
    .map((i) => (typeof i.sourceRef === 'string' ? i.sourceRef : ''))
    .filter((r) => r.startsWith(prefix));

/** An item code such as OPP-0038 or BUG-12; anything else is left out. */
const CODE = /^[A-Z]{2,6}-\d{1,6}$/;
const codesOf = (refs: string[], prefix: string, max = 3): string[] => {
  const codes = refs
    .map((r) => r.slice(prefix.length).trim())
    .filter((c) => CODE.test(c));
  return [...new Set(codes)].slice(0, max);
};

/** A Manual page title, cut short and kept to plain characters. */
const pageTitle = (v: unknown): string | null => {
  if (typeof v !== 'string') return null;
  const t = v
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!t) return null;
  return t.length > 60 ? `${t.slice(0, 57).trimEnd()}…` : t;
};

/** The analytics window an answer states ("last 90 days"). */
const windowLabel = (out: Record<string, unknown>): string | null => {
  const w = out.window as { label?: unknown } | undefined;
  return w && typeof w.label === 'string' && w.label.trim()
    ? w.label.trim().slice(0, 40)
    : null;
};

const countOr = (n: number, one: string, many: string) =>
  n ? plural(n, one, many) : NOTHING;

const STEP_WORDS: Record<string, StepWords> = {
  hub_interview_context: {
    doing: 'Reading your idea and what is settled so far',
    done: 'Read your idea and what is settled so far',
    what: 'your idea',
    found: (o) => {
      const criteria = arr(o.criteria) as { verdict?: unknown }[];
      if (!criteria.length) return 'nothing settled yet';
      const met = criteria.filter((c) => c?.verdict === 'met').length;
      return `${met} of ${criteria.length} checks settled`;
    },
  },
  [HUB_STRATEGY_OVERVIEW_TOOL]: {
    doing: 'Reading the Strategy page',
    done: 'Read the Strategy page',
    what: 'the Strategy page',
    found: (o) => {
      const bets = arr(o.bets).length;
      const goals = arr(o.strategyGoals).length + arr(o.productGoals).length;
      if (!bets && !goals && !o.summary) return NOTHING;
      return [
        plural(bets, 'bet', 'bets'),
        ...(goals ? [plural(goals, 'goal', 'goals')] : []),
      ].join(', ');
    },
  },
  [HUB_STRATEGY_READ_TOOL]: {
    doing: 'Reading the strategy',
    done: 'Read the strategy',
    what: 'the strategy',
    found: (o) => {
      const all = arr(o.statements) as { state?: unknown; status?: unknown }[];
      if (!all.length) return NOTHING;
      const decided = all.filter(
        (s) => s?.state === 'decided' || s?.status === 'decided',
      ).length;
      return `${plural(all.length, 'statement', 'statements')}, ${decided} decided`;
    },
  },
  [HUB_CATALOG_TOOL]: {
    doing: 'Looking in the Ally catalog',
    done: 'Looked in the Ally catalog',
    what: 'the Ally catalog',
    found: (o) => {
      const roles = arr(o.roles).length;
      const orgs = arr(o.orgTypes).length;
      if (!roles && !orgs) return NOTHING;
      return `${plural(roles, 'role', 'roles')}, ${plural(orgs, 'kind of organisation', 'kinds of organisation')}`;
    },
  },
  [HUB_PROMPT_EDITS_TOOL]: {
    doing: 'Checking Skills Store edits',
    done: 'Checked Skills Store edits',
    what: 'the Skills Store',
    found: (o) => {
      const days = num(o.days) ?? 90;
      const edits = (arr(o.areas) as { edits?: unknown }[]).reduce(
        (n, a) => n + (num(a?.edits) ?? 0),
        0,
      );
      return edits
        ? `${plural(edits, 'edit', 'edits')} in the last ${days} days`
        : `none in the last ${days} days`;
    },
  },
  code_knowledge: {
    doing: 'Looking up what Ally already has',
    done: 'Looked up what Ally already has',
    what: 'the product catalogue',
    found: (o) =>
      countOr(
        arr(o.catalog).length +
          (arr(o.repoMaps) as { lines?: unknown }[]).reduce(
            (n, m) => n + arr(m?.lines).length,
            0,
          ),
        'match',
        'matches',
      ),
  },
  search_code: {
    doing: 'Searching the code',
    done: 'Searched the code',
    what: 'the code',
    found: (o) => countOr(arr(o.results).length, 'file', 'files'),
  },
  [HUB_RECENT_CHANGES_TOOL]: {
    doing: 'Checking recent code changes',
    done: 'Checked recent code changes',
    what: 'recent code changes',
    found: (o) =>
      countOr(items(o).length, 'merged pull request', 'merged pull requests'),
  },
  wiki_search: {
    doing: 'Searching the wiki',
    done: 'Searched the wiki',
    what: 'the wiki',
    found: (o) => countOr(arr(o.results).length, 'page', 'pages'),
  },
  analytics_usage: {
    doing: 'Checking usage',
    done: 'Checked usage',
    what: 'usage analytics',
    found: (o) =>
      items(o).length ? (windowLabel(o) ?? 'platform usage') : NOTHING,
  },
  analytics_language_quality: {
    doing: 'Checking language quality',
    done: 'Checked language quality',
    what: 'language quality analytics',
    found: (o) =>
      items(o).length ? (windowLabel(o) ?? 'judged roleplays') : NOTHING,
  },
  analytics_ai_spend: {
    doing: 'Checking AI spend',
    done: 'Checked AI spend',
    what: 'AI spend analytics',
    found: (o) =>
      items(o).length ? (windowLabel(o) ?? 'spend by AI task') : NOTHING,
  },
  manual_search: {
    doing: 'Searching the Product Manual',
    done: 'Searched the Product Manual',
    what: 'the Product Manual',
    found: (o) => {
      const all = items(o);
      if (!all.length) return NOTHING;
      const first = pageTitle(all[0].title);
      const n = plural(all.length, 'page', 'pages');
      return first ? `${n} (${first})` : n;
    },
  },
  manual_read: {
    doing: 'Reading a Product Manual page',
    done: 'Read a Product Manual page',
    what: 'the Product Manual',
    found: (o) => pageTitle(items(o)[0]?.title) ?? NOTHING,
  },
  user_interviews: {
    doing: 'Reading user interviews',
    done: 'Read user interviews',
    what: 'user interviews',
    found: (o) => countOr(items(o).length, 'note', 'notes'),
  },
  bug_reports: {
    doing: 'Checking bug reports',
    done: 'Checked bug reports',
    what: 'bug reports',
    found: (o) => {
      const refs = refsOf(o, 'bugs:').filter(
        (r) => !r.startsWith('bugs:reports-by-stage'),
      );
      if (!refs.length) return NOTHING;
      const codes = codesOf(refs, 'bugs:');
      const n = plural(refs.length, 'related report', 'related reports');
      return codes.length ? `${n} (${codes.join(', ')})` : n;
    },
  },
  roadmap_search: {
    doing: 'Searching the Roadmap',
    done: 'Searched the Roadmap',
    what: 'the Roadmap',
    found: (o) => {
      const refs = refsOf(o, 'roadmap:');
      if (!refs.length) return NOTHING;
      const codes = codesOf(refs, 'roadmap:');
      const n = plural(refs.length, 'similar idea', 'similar ideas');
      return codes.length ? `${n} (${codes.join(', ')})` : n;
    },
  },
  ux_friction: {
    doing: 'Checking UX friction',
    done: 'Checked UX friction',
    what: 'UX friction',
    found: (o) => countOr(items(o).length, 'finding', 'findings'),
  },
  context_library_search: {
    doing: 'Searching the Context Library',
    done: 'Searched the Context Library',
    what: 'the Context Library',
    found: (o) => {
      const refs = refsOf(o, 'context:');
      if (!refs.length) return NOTHING;
      const codes = codesOf(refs, 'context:');
      const n = plural(refs.length, 'guidance item', 'guidance items');
      return codes.length ? `${n} (${codes.join(', ')})` : n;
    },
  },
  // 12-23: the outside fact it looks for is the one part of a line a model writes, kept by code to
  // something outside Ally (`web-need.rules`), so a person sees why the web was searched.
  [HUB_WEB_PLAN_TOOL]: {
    doing: 'Checking whether the web is needed',
    done: (o) =>
      arr(o.facts).length ? 'Needs a web search' : 'No web search needed',
    what: 'the web',
    source: false,
    found: (o) => factsLine(o.facts) || null,
  },
  [HUB_WEB_RESULTS_TOOL]: {
    doing: 'Searching the web',
    done: (o) =>
      typeof o.searchedFor === 'string'
        ? `Searched the web for ${o.searchedFor}`
        : 'Searched the web',
    what: 'the web',
    found: (o) => countOr(num(o.recorded) ?? 0, 'page kept', 'pages kept'),
  },
  hub_record_research: {
    doing: 'Noting what it found',
    done: 'Noted what it found',
    what: 'its notes',
    source: false,
    found: (o) => countOr(arr(o.recorded).length, 'finding', 'findings'),
  },
};

/** The tools that get a line (grading, asking and the like are the drafting step). */
export const STEP_TOOLS = Object.keys(STEP_WORDS);
export const hasStepLine = (tool: string): boolean => tool in STEP_WORDS;

/** The line a step starts with. */
export function startStep(id: string, tool: string, at: Date): ResearchStep {
  const w = STEP_WORDS[tool];
  return {
    id,
    tool,
    source: w?.source !== false,
    status: 'running',
    label: w?.doing ?? 'Looking something up',
    detail: null,
    at: at.toISOString(),
    endedAt: null,
  };
}

/**
 * How a step ended, from its answer: `ok: false` (or a throw, passed as null) reads as a source
 * that couldn't be reached, and the run carries on.
 */
export function endStep(
  tool: string,
  answer: Record<string, unknown> | null,
  at: Date,
): Pick<ResearchStep, 'status' | 'label' | 'detail' | 'endedAt'> {
  const w = STEP_WORDS[tool];
  const failed = !answer || answer.ok === false || 'refused' in answer;
  if (!w || failed) {
    return {
      status: 'failed',
      label: `Couldn't reach ${w?.what ?? 'a source'}`,
      detail: 'carried on without it',
      endedAt: at.toISOString(),
    };
  }
  let detail: string | null;
  try {
    detail = w.found(answer);
  } catch {
    detail = NOTHING;
  }
  return {
    status: 'done',
    label: typeof w.done === 'function' ? w.done(answer) : w.done,
    detail,
    endedAt: at.toISOString(),
  };
}

/** One line of the trail as the page reads it. */
export interface TrailLine {
  id: string;
  status: ResearchStepStatus;
  label: string;
  detail: string | null;
  source: boolean;
}

/**
 * The steps as the page shows them, in order: a line said twice (the drafter reads the context
 * again) is shown once; a finished run drops lines still `running` (their call never came back).
 */
export function trailOf(steps: unknown, running: boolean): TrailLine[] {
  const seen = new Set<string>();
  const out: TrailLine[] = [];
  for (const raw of arr(steps)) {
    const s = raw as Partial<ResearchStep>;
    if (!s || typeof s.label !== 'string' || typeof s.id !== 'string') continue;
    const status: ResearchStepStatus =
      s.status === 'done' || s.status === 'failed' ? s.status : 'running';
    if (status === 'running' && !running) continue;
    const key = `${status}|${s.label}|${s.detail ?? ''}`;
    if (status !== 'running' && seen.has(key)) continue;
    seen.add(key);
    out.push({
      id: s.id,
      status,
      label: s.label,
      detail: typeof s.detail === 'string' ? s.detail : null,
      source: s.source !== false,
    });
  }
  return out;
}
