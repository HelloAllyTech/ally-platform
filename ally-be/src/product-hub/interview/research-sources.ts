/**
 * Chunk 10o: the interview researcher's checkable sources beyond the code (analytics, the Product
 * Manual, user interviews, bug reports, the old Roadmap and UX signals, and the web). Pure shaping
 * only: every number comes from the service the admin dashboard or the Strategy Agent already
 * reads (`research-sources.service.ts`), so there is one definition of each metric.
 *
 * Each tool answers with `items`, one per checkable fact: a `title` and `text` (what a finding may
 * cite and quote) and a `sourceRef` that starts with the source's class (`SOURCE_CLASS`). Code, not
 * the model, puts that `sourceRef` on a finding (`cleanFindings`), so the class of every finding is
 * known: the evidence rules can tell analytics from interviews from the web.
 */

import { LANGUAGE_NAME_MAP } from 'src/common/constants/translation.constants';
import { GROUNDED_REQUEST_USD } from 'src/strategy-agent/util/web-grounding';
import { SOURCE_CLASS_PREFIXES } from '../old-roadmap/old-roadmap.rules';

type SourceClass = (typeof SOURCE_CLASS_PREFIXES)[number];

/**
 * The class prefix of a finding's `sourceRef`, one per kind of source: the same list chunk 10n's
 * `two_sources` reads (`SOURCE_CLASS_PREFIXES`, `sourceClassOf` in old-roadmap.rules).
 */
export const SOURCE_CLASS = {
  ANALYTICS: 'analytics',
  WEB: 'web',
  INTERVIEWS: 'interviews',
  BUGS: 'bugs',
  MANUAL: 'manual',
  ROADMAP: 'roadmap',
  /** Chunk 10r: Context Library items, general guidance (weak for `two_sources`, like web). */
  CONTEXT: 'context',
} as const satisfies Record<string, SourceClass>;

/** The class prefix a `sourceRef` carries (`analytics:…` → analytics), or null when none. */
export function refClass(ref: string | null | undefined): SourceClass | null {
  const prefix = String(ref ?? '').split(':')[0];
  return (SOURCE_CLASS_PREFIXES as readonly string[]).includes(prefix)
    ? (prefix as SourceClass)
    : null;
}

export interface SourceItem {
  title: string;
  text: string;
  sourceRef: string;
}

/** The analytics windows every tool accepts (the admin Analytics page's range picker). */
export const RESEARCH_RANGES = ['30d', '90d', '12m'] as const;
export type ResearchRange = (typeof RESEARCH_RANGES)[number];
export const RANGE_DAYS: Record<ResearchRange, number> = {
  '30d': 30,
  '90d': 90,
  '12m': 365,
};
export const RANGE_LABEL: Record<ResearchRange, string> = {
  '30d': 'last 30 days',
  '90d': 'last 90 days',
  '12m': 'last 12 months',
};

export const researchRange = (v: unknown): ResearchRange =>
  (RESEARCH_RANGES as readonly string[]).includes(v as string)
    ? (v as ResearchRange)
    : '90d';

/**
 * Web search, on Gemini with Google Search grounding (owner, 12-10; since 12-23 only for the facts
 * `web-need.rules` lets through, WEB_FACTS_PER_RUN at most). Gemini 2.x bills $35 per 1,000 grounded requests ($0.035 each, on top
 * of tokens), charged to the run's cap only when a search succeeds.
 */
export const WEB_SEARCH_USD = GROUNDED_REQUEST_USD;
/** How many web results one run may record as seen. */
export const WEB_RESULTS_PER_RUN = 30;

const ANALYTICS_PAGE = '/analytics';
const TEST_ORGS = 'test organisations excluded';
const fmt = (n: number, digits = 0): string =>
  Number.isFinite(n)
    ? n.toLocaleString('en-US', {
        maximumFractionDigits: digits,
        minimumFractionDigits: 0,
      })
    : '0';
const day = (d: string | Date): string =>
  (typeof d === 'string' ? d : d.toISOString()).slice(0, 10);

/** The window a result covers, as every result states it. */
export interface ResearchWindow {
  from: string;
  to: string;
  label: string;
}

export function windowOf(
  range: ResearchRange,
  now = new Date(),
): ResearchWindow {
  return {
    from: day(new Date(now.getTime() - RANGE_DAYS[range] * 86_400_000)),
    to: day(now),
    label: RANGE_LABEL[range],
  };
}

/** `analytics:<metric> <page link> <window>`: a person can open the page and check the number. */
export function analyticsRef(
  metric: string,
  page: string,
  w: ResearchWindow,
): string {
  return `${SOURCE_CLASS.ANALYTICS}:${metric} ${ANALYTICS_PAGE}?${page} ${w.from}..${w.to}`;
}

// ── Usage ──────────────────────────────────────────────────────────────────────

export interface UsageInput {
  range: ResearchRange;
  window: ResearchWindow;
  summary: {
    totalUsers: number;
    activeUsers: number;
    simulationsCompleted: number;
    retentionRatePct: number;
  };
  completedByBucket: { bucket: string; count: number }[];
  mix: {
    labels: string[];
    points: { bucket: string; label: string; sessions: number }[];
    totalSessions: number;
    unknownSessions: number;
  };
}

/** Active learners, roleplays and roleplays by language, from the Highlights tab's services. */
export function usageItems(u: UsageInput): SourceItem[] {
  const w = u.window;
  const platformPage = `tab=highlights&sub=platform&range=${u.range}`;
  const mixPage = `tab=highlights&sub=curriculum&range=${u.range}`;
  const out: SourceItem[] = [
    {
      title: `Analytics: active learners and roleplays, ${w.label}`,
      text:
        `${fmt(u.summary.activeUsers)} people practised at least one roleplay and ` +
        `${fmt(u.summary.simulationsCompleted)} roleplays were completed between ${w.from} and ` +
        `${w.to}; ${fmt(u.summary.retentionRatePct, 1)}% of the active people were returning ` +
        `users; ${fmt(u.summary.totalUsers)} registered users in all (${TEST_ORGS}).`,
      sourceRef: analyticsRef('usage', platformPage, w),
    },
  ];
  const buckets = u.completedByBucket.filter((b) => b.count >= 0);
  if (buckets.length) {
    out.push({
      title: `Analytics: completed roleplays over time, ${w.label}`,
      text:
        `Completed roleplays per period from ${w.from} to ${w.to} (${TEST_ORGS}): ` +
        buckets.map((b) => `${day(b.bucket)} ${fmt(b.count)}`).join(', ') +
        '.',
      sourceRef: analyticsRef('roleplays-over-time', platformPage, w),
    });
  }
  const byLanguage = new Map<string, number>();
  for (const p of u.mix.points) {
    byLanguage.set(p.label, (byLanguage.get(p.label) ?? 0) + p.sessions);
  }
  const total = u.mix.totalSessions;
  for (const label of u.mix.labels) {
    const n = byLanguage.get(label) ?? 0;
    if (!n) continue;
    const share = total > 0 ? (n / total) * 100 : 0;
    const months = u.mix.points
      .filter((p) => p.label === label)
      .map((p) => `${day(p.bucket).slice(0, 7)} ${fmt(p.sessions)}`)
      .join(', ');
    out.push({
      title: `Analytics: ${label} roleplays, ${w.label}`,
      text:
        `${fmt(n)} completed roleplays in ${label} between ${w.from} and ${w.to}, ` +
        `${fmt(share, 1)}% of ${fmt(total)} (${TEST_ORGS}). By month: ${months}.`,
      sourceRef: analyticsRef(
        `roleplays-by-language/${slug(label)}`,
        mixPage,
        w,
      ),
    });
  }
  return out;
}

// ── Language quality ──────────────────────────────────────────────────────────

export interface LanguageQualityInput {
  range: ResearchRange;
  window: ResearchWindow;
  judgeModel: string | null;
  judgePromptVersion: string | null;
  sessionsJudged: number;
  turnsJudged: number;
  totalWeightedRatePer100: number;
  rateByLanguage: {
    language: string;
    sessionsJudged: number;
    nTurns: number;
    weightedRatePer100: number;
  }[];
  errorRateByDimension: {
    dimension: string;
    weightedRatePer100: number;
    nTurns: number;
  }[];
}

/**
 * The language judge's error rate per 100 judged AI turns, overall, by language and by dimension:
 * the Language tab's numbers. Severity-weighted (minor 1, major 5, critical 10), pinned to the
 * latest judge version, as the tab shows them.
 */
export function languageQualityItems(q: LanguageQualityInput): SourceItem[] {
  const w = q.window;
  if (!q.sessionsJudged) return [];
  const judge = `judge ${q.judgeModel ?? 'unknown'} prompt ${q.judgePromptVersion ?? 'unknown'}`;
  const how =
    'severity-weighted language-judge errors per 100 judged AI turns (minor 1, major 5, critical 10)';
  const page = `tab=language&range=${q.range}`;
  const out: SourceItem[] = [
    {
      title: `Analytics: roleplay language quality, all languages, ${w.label}`,
      text:
        `${fmt(q.totalWeightedRatePer100 ?? 0, 1)} ${how} across ${fmt(q.sessionsJudged)} judged ` +
        `roleplays and ${fmt(q.turnsJudged)} AI turns between ${w.from} and ${w.to} ` +
        `(${judge}; ${TEST_ORGS}).`,
      sourceRef: analyticsRef('language-quality', page, w),
    },
  ];
  for (const r of q.rateByLanguage) {
    if (!r.nTurns) continue;
    const name = languageName(r.language);
    out.push({
      title: `Analytics: ${name} roleplay language quality, ${w.label}`,
      text:
        `${name}: ${fmt(r.weightedRatePer100, 1)} ${how}, over ${fmt(r.sessionsJudged)} ` +
        `judged roleplays and ${fmt(r.nTurns)} AI turns between ${w.from} and ${w.to} ` +
        `(${judge}; ${TEST_ORGS}).`,
      sourceRef: analyticsRef(
        `language-quality/${slug(r.language)}`,
        `${page}&lang=${encodeURIComponent(r.language)}`,
        w,
      ),
    });
  }
  const dims = q.errorRateByDimension
    .filter((d) => d.nTurns > 0 && d.weightedRatePer100 > 0)
    .sort((a, b) => b.weightedRatePer100 - a.weightedRatePer100);
  if (dims.length) {
    out.push({
      title: `Analytics: language errors by dimension, ${w.label}`,
      text:
        `Errors per 100 judged AI turns by dimension between ${w.from} and ${w.to} ` +
        `(${judge}; ${TEST_ORGS}): ` +
        dims
          .map((d) => `${d.dimension} ${fmt(d.weightedRatePer100, 1)}`)
          .join(', ') +
        '.',
      sourceRef: analyticsRef('language-quality/by-dimension', page, w),
    });
  }
  return out;
}

/**
 * A judged language as a person reads it: the judge stores locale codes (`hi-IN`), so the item
 * names the language too ("Hindi (hi-IN)") and a finding about Hindi can cite it. A value that is
 * already a name, or an unknown code, is kept as it is.
 */
export function languageName(language: string): string {
  const code = String(language ?? '').trim();
  const name = LANGUAGE_NAME_MAP[code.split(/[-_]/)[0].toLowerCase()];
  return name && name.toLowerCase() !== code.toLowerCase()
    ? `${name} (${code})`
    : code;
}

/**
 * Chunk 10o follow-up: `analytics_language_quality` narrowed to the languages an idea is about
 * (`languages: ["Hindi", "kn"]`, names or codes). The overall rate and the by-dimension item stay,
 * so a language's figure is read against the whole; no match leaves every item.
 */
export function onlyLanguages(
  items: SourceItem[],
  languages: string[],
): { items: SourceItem[]; matched: boolean } {
  const wanted = languages
    .map((l) => String(l).trim().toLowerCase())
    .filter(Boolean);
  if (!wanted.length) return { items, matched: true };
  const perLanguage = (i: SourceItem) =>
    /^analytics:language-quality\/(?!by-dimension\b)/.test(i.sourceRef);
  const hit = (i: SourceItem) => {
    const t = i.title.toLowerCase();
    // "Analytics: Hindi (hi-IN) roleplay …": the name, or the code's start.
    return wanted.some((w) => t.includes(`: ${w} `) || t.includes(`(${w}`));
  };
  const kept = items.filter((i) => !perLanguage(i) || hit(i));
  const matched = kept.some(perLanguage);
  return matched ? { items: kept, matched } : { items, matched };
}

// ── AI spend ──────────────────────────────────────────────────────────────────

export interface SpendInput {
  range: ResearchRange;
  window: ResearchWindow;
  points: { task: string; estimatedCostUsd: number; calls: number }[];
}

/** Estimated AI spend by AI task: the AI cost tab's numbers, summed over models. */
export function spendItems(s: SpendInput, top = 15): SourceItem[] {
  const w = s.window;
  const byTask = new Map<string, { usd: number; calls: number }>();
  for (const p of s.points) {
    const key = p.task || 'unknown';
    const cur = byTask.get(key) ?? { usd: 0, calls: 0 };
    cur.usd += Number(p.estimatedCostUsd) || 0;
    cur.calls += Number(p.calls) || 0;
    byTask.set(key, cur);
  }
  const total = [...byTask.values()].reduce((n, t) => n + t.usd, 0);
  const page = `tab=cost&range=${s.range}`;
  const ranked = [...byTask.entries()].sort((a, b) => b[1].usd - a[1].usd);
  const out: SourceItem[] = [
    {
      title: `Analytics: AI spend, ${w.label}`,
      text:
        `Estimated AI spend $${fmt(total, 2)} between ${w.from} and ${w.to} across ` +
        `${ranked.length} AI tasks (${TEST_ORGS}; tenantless calls such as judges are counted).`,
      sourceRef: analyticsRef('ai-spend', page, w),
    },
  ];
  for (const [task, t] of ranked.slice(0, top)) {
    out.push({
      title: `Analytics: AI spend on ${task}, ${w.label}`,
      text:
        `${task}: estimated $${fmt(t.usd, 2)} over ${fmt(t.calls)} calls between ${w.from} and ` +
        `${w.to}, ${fmt(total > 0 ? (t.usd / total) * 100 : 0, 1)}% of all AI spend (${TEST_ORGS}).`,
      sourceRef: analyticsRef(`ai-spend/${slug(task)}`, page, w),
    });
  }
  return out;
}

// ── Shared sources (the Strategy Agent's tools, re-labelled) ──────────────────

type Row = Record<string, unknown>;
const s = (v: unknown, max = 600): string =>
  typeof v === 'string' ? v.trim().slice(0, max) : v == null ? '' : String(v);
const list = (v: unknown): Row[] =>
  Array.isArray(v)
    ? (v.filter((x) => x && typeof x === 'object') as Row[])
    : [];

export function manualHitItems(result: Row): SourceItem[] {
  return list(result.hits).map((h) => ({
    title: `Product Manual: ${s(h.title, 160)}`,
    text: s(h.snippet, 600),
    sourceRef: `${SOURCE_CLASS.MANUAL}:${s(h.slug, 200)}`,
  }));
}

export function manualPageItems(result: Row): SourceItem[] {
  if (result.ok === false || !result.slug) return [];
  return [
    {
      title: `Product Manual: ${s(result.title, 160)}`,
      text: s(result.body, 6000),
      sourceRef: `${SOURCE_CLASS.MANUAL}:${s(result.slug, 200)}`,
    },
  ];
}

export function interviewItems(result: Row): SourceItem[] {
  return list(result.interviews).map((i) => {
    const date = i.date ? day(i.date as string | Date) : 'undated';
    return {
      title: `User interview: ${s(i.title, 160)} (${date})`,
      text: s(i.summary, 1500),
      sourceRef: `${SOURCE_CLASS.INTERVIEWS}:${s(i.title, 120)} ${date}`,
    };
  });
}

export function roadmapItems(result: Row): SourceItem[] {
  return list(result.matches).map((m) => ({
    title: `Old Roadmap ${s(m.code, 20)} (${s(m.type, 20)}, ${s(m.stage, 30)})`,
    text: [s(m.productGoal, 300), s(m.description, 400)]
      .filter(Boolean)
      .join(' '),
    sourceRef: `${SOURCE_CLASS.ROADMAP}:${s(m.code, 20)}`,
  }));
}

export function uxItems(result: Row): SourceItem[] {
  const scan = (result.scan ?? null) as Row | null;
  const windowText = scan
    ? ` (UX scan ${s(scan.windowFrom, 10).slice(0, 10)}..${s(scan.windowTo, 10).slice(0, 10)})`
    : '';
  return [
    ...list(result.findings).map((f) => ({
      title: `UX friction: ${s(f.title, 160)}`,
      text:
        `${s(f.title, 300)}${f.route ? ` on ${s(f.route, 120)}` : ''}` +
        `${f.severity ? `, severity ${s(f.severity, 20)}` : ''}, status ${s(f.status, 20)}` +
        windowText,
      sourceRef: `${SOURCE_CLASS.ROADMAP}:ux-signal/${s(f.id, 60)}`,
    })),
    ...list(result.suggestions).map((g) => ({
      title: `UX suggestion: ${s(g.title, 160)}`,
      text: [s(g.title, 300), s(g.rationale, 600), s(g.window, 60)]
        .filter(Boolean)
        .join(' '),
      sourceRef: `${SOURCE_CLASS.ROADMAP}:ux-suggestion/${s(g.id, 60)}`,
    })),
  ];
}

export interface BugReportCounts {
  byStage: { stage: string; n: number }[];
  recent: {
    code: string;
    stage: string;
    createdAt: string | Date;
    title: string;
  }[];
}

/** Bug reports (old Roadmap, type bug) as counts and titles, plus Bug Hunter's open findings. */
export function bugItems(reports: BugReportCounts, hunter: Row): SourceItem[] {
  const total = reports.byStage.reduce((n, r) => n + r.n, 0);
  const out: SourceItem[] = [];
  if (total) {
    out.push({
      title: 'Bug reports: counts by stage',
      text:
        `${fmt(total)} bug reports on the Roadmap (test organisations excluded): ` +
        reports.byStage.map((r) => `${r.stage} ${fmt(r.n)}`).join(', ') +
        '.',
      sourceRef: `${SOURCE_CLASS.BUGS}:reports-by-stage /roadmap/bugs`,
    });
  }
  for (const r of reports.recent) {
    out.push({
      title: `Bug report ${r.code}: ${s(r.title, 140)}`,
      text: `${s(r.title, 200)} (stage ${r.stage}, reported ${day(r.createdAt)})`,
      sourceRef: `${SOURCE_CLASS.BUGS}:${r.code}`,
    });
  }
  for (const f of list(hunter.findings)) {
    out.push({
      title: `Bug Hunter finding: ${s(f.title, 160)}`,
      text:
        `${s(f.title, 300)} in ${s(f.repo, 60)}` +
        `${f.file ? ` (${s(f.file, 160)})` : ''}, status ${s(f.status, 20)}`,
      sourceRef: `${SOURCE_CLASS.BUGS}:finding/${s(f.id, 60)}`,
    });
  }
  return out;
}

/** A web result the provider returned, as ally-ai read it from the search's own blocks. */
export function webItems(
  input: unknown,
  max = WEB_RESULTS_PER_RUN,
): SourceItem[] {
  const out: SourceItem[] = [];
  const seen = new Set<string>();
  for (const r of list(input)) {
    const url = s(r.url, 500);
    if (!/^https?:\/\//i.test(url) || seen.has(url)) continue;
    seen.add(url);
    out.push({
      title: s(r.title, 200) || url,
      text: s(r.text, 2000),
      sourceRef: `${SOURCE_CLASS.WEB}:${url}`,
    });
    if (out.length >= max) break;
  }
  return out;
}

// ── Context Library (chunk 10r) ────────────────────────────────────────────────

/** Items one Context Library search returns to the researcher. */
export const CONTEXT_RESULTS_LIMIT = 8;
/** Context Library searches one run may make (a deep pass has 8 research steps in all). */
export const CONTEXT_SEARCHES_PER_RUN = 4;
/** Queries one search may carry. */
export const CONTEXT_QUERIES_PER_SEARCH = 4;

/** An item the Context Library's retrieval returned (`ContextRetrievalService.search`). */
export interface ContextHit {
  code: string;
  statement: string;
  /** The collection profile's compact card: code, facets, band, statement, when it applies. */
  card: string;
  band: string;
}

export interface ContextSourceItem extends SourceItem {
  code: string;
  band: string;
}

/** A Context Library code (`FP-0142`, `LD-0004`); anything else is left out. */
export const CONTEXT_CODE = /^[A-Z]{2,4}-\d{1,6}$/;

/** What the researcher reads with every Context Library answer. */
export const CONTEXT_NOTE =
  'General product, UX, engineering and learning-design guidance, and Builder and Bug Hunter lessons: ' +
  'use it for how to do something (approach, scope, how to measure success, risks) and to back a ' +
  "proposed answer. It is never evidence that Ally's users need something, so it never settles " +
  'the evidence check on its own.';

/**
 * Context Library hits as sources: `context:<CODE>`, set here (never by the model), titled with
 * the code so a finding that names the code or the title matches it (`cleanFindings`). A code
 * survives the data fence: it has too few digits for the phone pattern.
 */
export function contextItems(
  hits: ContextHit[],
  max = CONTEXT_RESULTS_LIMIT,
): ContextSourceItem[] {
  const out: ContextSourceItem[] = [];
  const seen = new Set<string>();
  for (const h of hits) {
    const code = s(h?.code, 20).toUpperCase();
    if (!CONTEXT_CODE.test(code) || seen.has(code)) continue;
    seen.add(code);
    const statement = s(h.statement, 300);
    out.push({
      title: `Context Library ${code}: ${statement}`.slice(0, 200),
      text: s(h.card, 1200) || statement,
      sourceRef: `${SOURCE_CLASS.CONTEXT}:${code}`,
      code,
      band: s(h.band, 20),
    });
    if (out.length >= max) break;
  }
  return out;
}

/** The researcher's queries: `queries` (a list or one string) or `query`, trimmed, deduped, capped. */
export function contextQueries(input: Record<string, unknown>): string[] {
  const raw = Array.isArray(input.queries)
    ? input.queries
    : [input.queries, input.query];
  const out: string[] = [];
  for (const q of raw) {
    const t = typeof q === 'string' ? q.trim().slice(0, 200) : '';
    if (t && !out.includes(t)) out.push(t);
    if (out.length >= CONTEXT_QUERIES_PER_SEARCH) break;
  }
  return out;
}

function slug(v: string): string {
  return (
    String(v)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 60) || 'unknown'
  );
}
