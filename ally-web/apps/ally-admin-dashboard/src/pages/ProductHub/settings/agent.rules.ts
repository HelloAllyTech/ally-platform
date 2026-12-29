import type { HubModelRole } from "@api/productHub";
import type { HubAgentSettings, HubAgentSource } from "@api/productHubGenerator";

import { hubAgentCopy, hubModelsCopy, settingsBarCopy as bar } from "../copy";

/** What an edit to Settings › Agent changes, in words: the save bar and History share it. Pure. */
const c = hubAgentCopy.settings;

/** Everything the tab holds, by the name ally-be saves it under. */
export type AgentValues = Partial<HubAgentSettings> & {
  composerAgent?: boolean;
  researchWebSearch?: boolean;
  composerReportsBugs?: boolean;
} & Partial<Record<HubModelRole, string | null>>;

export interface Change {
  name: string;
  was: string;
  now: string;
}

export const hourOf = (hour: number): string => `${String(hour).padStart(2, "0")}:00`;

/** ally-be `HUB_AGENT_BOUNDS`, for the numbers on the page. */
export const AGENT_BOUNDS = {
  minPerDay: [0, 20],
  maxPerDay: [1, 20],
  evidenceMinSignals: [2, 10],
  evidenceMinPersonNotes: [0, 5],
  questionsPerDay: [1, 30],
  queueMax: [1, 50],
  questionDays: [1, 30],
  monthlyUsd: [0, 200],
  sharedMonthlyUsd: [0, 1000],
  bucketLane: [0, 100],
  bucketEmerging: [0, 100],
  bucketWildcard: [0, 100],
  candidatesPerRun: [5, 30],
  explorationOneIn: [0, 10],
  promotionAccepts: [2, 10],
  promotionSources: [1, 5],
  strategyAskAgainWeeks: [1, 26],
  laneSilentWeeks: [2, 26],
} as const;
export type NumberKey = keyof typeof AGENT_BOUNDS;

export const NUMBER_NAMES: Record<NumberKey, string> = {
  minPerDay: c.many.leastName,
  maxPerDay: c.many.mostName,
  evidenceMinSignals: c.many.sources,
  evidenceMinPersonNotes: c.many.notes,
  questionsPerDay: c.many.questionsPerDay,
  queueMax: c.many.waiting,
  questionDays: c.many.questionsWait,
  monthlyUsd: c.when.monthlyMost,
  sharedMonthlyUsd: c.when.together,
  bucketLane: c.fine.fits,
  bucketEmerging: c.fine.supported,
  bucketWildcard: c.fine.unusual,
  candidatesPerRun: c.fine.weighs,
  explorationOneIn: c.fine.tryNew,
  promotionAccepts: c.fine.acceptedFirst,
  promotionSources: c.fine.kindsOfSource,
  strategyAskAgainWeeks: c.fine.weeksAgain,
  laneSilentWeeks: c.fine.weeksQuiet,
};

const SWITCH_NAMES: Record<string, string> = {
  enabled: c.enabledName,
  dailyNotes: c.when.dailyNotes,
  laneHypotheses: c.fine.undecidedBets,
  useLessons: c.learned.use,
  runsPmJobs: c.pmJobs.tick,
  composerAgent: c.when.readsEach,
  researchWebSearch: c.when.web,
  composerReportsBugs: c.when.bugs,
};
const MODEL_ROLES = ["drafter", "critic", "backup"] as const;

const onOff = (on: unknown) => (on ? c.on : c.off);
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/**
 * Every setting that differs, `after` holding only what may have changed. A setting this page
 * doesn't show (a batch size, say) is left out rather than named by its key.
 */
export const agentChanges = (
  before: AgentValues,
  after: AgentValues,
  modelLabel: (model: string) => string = m => m,
): Change[] => {
  const out: Change[] = [];
  const b = before as Record<string, unknown>;
  const a = after as Record<string, unknown>;
  const add = (name: string, was: string, now: string) => {
    if (was !== now) out.push({ name, was, now });
  };
  for (const key of Object.keys(a)) {
    if (same(a[key], b[key])) continue;
    if (key in NUMBER_NAMES)
      add(NUMBER_NAMES[key as NumberKey], String(b[key] ?? "–"), String(a[key]));
    else if (key in SWITCH_NAMES) add(SWITCH_NAMES[key], onOff(b[key]), onOff(a[key]));
    // Stored the other way round: on, the agent writes up its own pick.
    else if (key === "autoDraft") add(c.many.cards, onOff(!b[key]), onOff(!a[key]));
    else if (key === "hourIst")
      add(c.when.hourWeekly, hourOf(Number(b[key])), hourOf(Number(a[key])));
    else if (key === "weekday")
      add(c.when.day, c.when.days[Number(b[key])] ?? "–", c.when.days[Number(a[key])] ?? "–");
    else if (key === "sources" || key === "sourceWeights") {
      const was = (b[key] ?? {}) as Record<string, boolean | number>;
      for (const [k, v] of Object.entries((a[key] ?? {}) as Record<string, boolean | number>)) {
        const source = c.sources[k as HubAgentSource] ?? k;
        if (key === "sources") add(source, onOff(was[k] ?? true), onOff(v));
        else add(c.fine.weightName(source), String(was[k] ?? 1), String(v));
      }
    } else if (key === "themeBuckets") {
      const now = (a[key] ?? {}) as Record<string, string>;
      const was = (b[key] ?? {}) as Record<string, string>;
      for (const theme of new Set([...Object.keys(was), ...Object.keys(now)]))
        add(
          hubAgentCopy.draft.subject(theme),
          c.fine.movedTo[was[theme]] ?? c.fine.notMoved,
          c.fine.movedTo[now[theme]] ?? c.fine.notMoved,
        );
    } else if ((MODEL_ROLES as readonly string[]).includes(key)) {
      const model = (v: unknown) => (v ? modelLabel(String(v)) : c.fine.defaultModel);
      add(
        c.fine.modelName(hubModelsCopy.roles[key as HubModelRole].label),
        model(b[key]),
        model(a[key]),
      );
    }
  }
  return out;
};

/** What stops a save, in the order the page shows it. */
export const agentProblems = (v: HubAgentSettings): string[] => {
  const out: string[] = [];
  for (const key of Object.keys(AGENT_BOUNDS) as NumberKey[]) {
    const n = v[key];
    if (n === undefined) continue;
    const [lo, hi] = AGENT_BOUNDS[key];
    if (Number.isNaN(n)) out.push(bar.emptyNumber);
    else if (n < lo || n > hi || (!key.endsWith("onthlyUsd") && !Number.isInteger(n)))
      out.push(c.range(NUMBER_NAMES[key], lo, hi));
  }
  if ((v.minPerDay ?? 0) > (v.maxPerDay ?? Infinity)) out.push(bar.leastOverMost(c.many.legend));
  if (v.evidenceMinPersonNotes > v.evidenceMinSignals) out.push(c.many.notesOverSources);
  if (v.bucketLane !== undefined) {
    const total = v.bucketLane + (v.bucketEmerging ?? 0) + (v.bucketWildcard ?? 0);
    if (total !== 100 && !Number.isNaN(total)) out.push(c.fine.mixSum(total));
  }
  for (const [k, w] of Object.entries(v.sourceWeights ?? {}))
    if (typeof w !== "number" || Number.isNaN(w) || w < 0 || w > 3)
      out.push(c.range(c.fine.weightName(c.sources[k] ?? k), 0, 3));
  return [...new Set(out)];
};
