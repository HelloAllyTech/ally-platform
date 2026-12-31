/**
 * 12-24 (owner): a Hub agent draft a product owner accepted gets its full PRD at once, whether or
 * not its case locked. The writer reads the draft's own answers and the signals they cite, both
 * for a draft that answered the case and for an older one that wrote PRD sections. A section with
 * too few sources behind it is written all the same, and marked as needing evidence. Pure
 * functions only (tested in `test/accepted-draft.spec.ts`).
 */
import {
  CONTEXT_SOURCES,
  HUB_AGENT_AUTHOR,
} from '../generator/generator.constants';
import {
  SIGNAL_SOURCE_LABEL,
  signalOrigin,
} from '../generator/case-evidence.rules';
import { draftPrdSections } from '../generator/generator.store';
import type { MiniPrd } from '../generator/mini-prd.rules';
import {
  PRD_ALL_SECTIONS,
  PRD_DOC_HEADINGS,
  PRD_SECTION_OF_CHECK,
  PRD_SECTIONS_BY_AGENT,
  type PrdDocSectionKey,
} from './prd-document.constants';
import {
  contextSource,
  dayLabel,
  readable,
  type DocSource,
  type WriterFact,
} from './prd-document.rules';
import type { OnePage } from '../shelf/one-page.rules';
import { isOutsideEvidence } from './prd-evidence.rules';

/** The accepted draft an Opportunity came from, as the store reads it. */
export interface AcceptedDraft {
  id: string;
  summary: string;
  prd: Record<string, string>;
  miniPrd: MiniPrd | null;
  /** 12-29: the bet the product owner approved. */
  onePage?: OnePage | null;
  caseCriteriaSetId: string | null;
  claims: { section: string; text: string; signalRefs: string[] }[] | null;
  questions:
    | {
        text: string;
        status: string;
        answer: { text: string; userId: number } | null;
      }[]
    | null;
  reviewer: { checklist?: { key: string; met: boolean }[] } | null;
  createdAt: Date | string;
  signals: AcceptedDraftSignal[];
}

export interface AcceptedDraftSignal {
  ref: string;
  source: string;
  sourceRef: string;
  quote: string | null;
  noteId: string | null;
  noteBody: string | null;
  noteAuthorUserId: number | null;
  noteAuthorName: string | null;
  seenAt: Date | string | null;
}

/** People or sources a section needs before it stands without the mark (as the case's rule). */
export const ENOUGH_ORIGINS = 2;

/** Sections the mark says nothing about: they join the others, or list what is open. */
const NEVER_MARKED: readonly PrdDocSectionKey[] = [
  'summary',
  'userStory',
  'existing',
  'assumptions',
  'evidence',
  'openQuestions',
];

/** Every section the writer composes: a draft writes the whole PRD, not one piece's part. */
export const FULL_PRD_SECTIONS: PrdDocSectionKey[] = PRD_ALL_SECTIONS.filter(
  (k) =>
    PRD_SECTIONS_BY_AGENT.idea.includes(k) ||
    PRD_SECTIONS_BY_AGENT.prd.includes(k),
);

/** Where a claim or an answer of the draft goes: its PRD section, or its check's. */
const sectionOf = (key: string): PrdDocSectionKey =>
  PRD_SECTION_OF_CHECK[key] ??
  ((PRD_ALL_SECTIONS as readonly string[]).includes(key)
    ? (key as PrdDocSectionKey)
    : 'problem');

const at = (d: Date | string | null | undefined) =>
  d == null ? '' : new Date(d).toISOString();

/** A signal's words, once: an imported item often repeats its title as its text. */
export function signalText(s: AcceptedDraftSignal): string {
  // A withdrawn note is not quoted.
  if (s.noteId && !s.noteBody) return '';
  const lines = (s.noteBody ?? s.quote ?? '')
    .split('\n')
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .filter(Boolean);
  return [...new Set(lines)].join(' ');
}

const BUGS = new Set(['bug_hunter', 'issue_reports']);
const MEASURED = new Set([
  'analytics',
  'org_usage',
  'quality_judges',
  'ai_costs',
]);

/** A signal as a source people read; its key says whether it can stand as evidence. */
export function signalSource(s: AcceptedDraftSignal, day: string): DocSource {
  const name = SIGNAL_SOURCE_LABEL[s.source] ?? 'Found by the Hub';
  const said = readable(signalText(s), 60);
  const label = said ? `${name} · ${said}` : name;
  const seen = at(s.seenAt) || day;
  if (s.noteAuthorUserId)
    return {
      key: `note:${s.ref}`,
      kind: 'answer',
      label: `${(s.noteAuthorName ?? '').trim().split(/\s+/)[0] || 'Someone'}'s note, ${dayLabel(seen)}`,
      href: null,
      userId: Number(s.noteAuthorUserId),
      name: s.noteAuthorName,
      at: seen,
    };
  if (s.source === 'codebase')
    return {
      key: `code:${s.ref}`,
      kind: 'finding',
      label: 'How Ally works today',
      href: null,
      technical: s.sourceRef,
    };
  // Guidance, opened in the Context Library by its code: never evidence.
  if (s.source === 'context_library') return contextSource(s.sourceRef ?? '');
  const url = /https?:\/\/\S+/.exec(s.sourceRef ?? '')?.[0] ?? null;
  if (s.source === 'web' || s.source === 'watch_list')
    return { key: `web:${s.ref}`, kind: 'web', label, href: url };
  if (MEASURED.has(s.source))
    return { key: `analytics:${s.ref}`, kind: 'analytics', label, href: null };
  const cls = BUGS.has(s.source)
    ? 'bugs'
    : s.source === 'roadmap_ideas'
      ? 'roadmap'
      : s.source === 'ux_signals'
        ? 'interviews'
        : 'finding';
  return { key: `${cls}:${s.ref}`, kind: 'finding', label, href: null };
}

export interface AcceptedDraftFacts {
  facts: Omit<WriterFact, 'id'>[];
  sources: Record<string, DocSource>;
  /** Sections with fewer than 2 people or sources behind them. */
  needsEvidence: PrdDocSectionKey[];
}

/**
 * The accepted draft as facts for the writer: each section the product owner read, what its claims
 * cite, and what people answered to the draft's questions.
 */
export function acceptedDraftFacts(d: AcceptedDraft): AcceptedDraftFacts {
  const day = at(d.createdAt);
  const byRef = new Map(
    d.signals.filter((s) => signalText(s)).map((s) => [s.ref, s]),
  );
  const sources: Record<string, DocSource> = {};
  const keyOf = new Map<string, string>();
  for (const s of byRef.values()) {
    const src = signalSource(s, day);
    sources[src.key] = src;
    keyOf.set(s.ref, src.key);
  }
  const cited = new Map<PrdDocSectionKey, Set<string>>();
  for (const c of d.claims ?? [])
    for (const r of c.signalRefs ?? []) {
      if (!byRef.has(r)) continue;
      const k = sectionOf(c.section);
      cited.set(k, (cited.get(k) ?? new Set()).add(r));
    }
  const failed = new Set(
    (d.reviewer?.checklist ?? [])
      .filter((c) => !c.met)
      .map((c) => sectionOf(c.key)),
  );
  const origins = (k: PrdDocSectionKey) =>
    new Set(
      [...(cited.get(k) ?? [])]
        .map((r) => byRef.get(r)!)
        .filter((s) => !CONTEXT_SOURCES.has(s.source))
        .map(signalOrigin),
    ).size;

  const facts: Omit<WriterFact, 'id'>[] = [];
  const needsEvidence: PrdDocSectionKey[] = [];
  const agent: DocSource = {
    key: 'agent:draft',
    kind: 'agent',
    label: `${HUB_AGENT_AUTHOR}'s draft`,
    href: null,
  };
  for (const [key, text] of Object.entries(draftPrdSections(d))) {
    if (!text?.trim()) continue;
    const section = sectionOf(key);
    const refs = [...(cited.get(section) ?? [])];
    const marked = !NEVER_MARKED.includes(section);
    if (marked && (origins(section) < ENOUGH_ORIGINS || failed.has(section)))
      needsEvidence.push(section);
    if (!refs.length) sources[agent.key] = agent;
    facts.push({
      text: text.replace(/\s+/g, ' ').trim(),
      context: [`The accepted draft · ${PRD_DOC_HEADINGS[section]}`],
      sections: [section],
      sources: refs.length ? refs.map((r) => keyOf.get(r)!) : [agent.key],
      at: day,
      correction: false,
      ...(marked && !refs.length ? { assumed: 'unsourced' as const } : {}),
    });
  }
  for (const s of byRef.values()) {
    const key = keyOf.get(s.ref)!;
    const for_ = PRD_ALL_SECTIONS.filter((k) => cited.get(k)?.has(s.ref));
    const own: PrdDocSectionKey[] =
      s.source === 'codebase'
        ? ['existing']
        : isOutsideEvidence(sources[key]) || s.noteAuthorUserId
          ? ['evidence']
          : [];
    facts.push({
      text: signalText(s),
      context: [`${SIGNAL_SOURCE_LABEL[s.source] ?? 'Found by the Hub'}`],
      sections: [...new Set([...for_, ...own])],
      sources: [key],
      at: at(s.seenAt) || day,
      correction: false,
    });
  }
  for (const [n, q] of (d.questions ?? []).entries()) {
    const text = q.answer?.text?.trim();
    if (q.status !== 'answered' || !text) continue;
    const src: DocSource = {
      key: `answer:draft:${n}`,
      kind: 'answer',
      label: 'An answer to the draft',
      href: null,
      userId: q.answer!.userId,
      name: null,
      at: null,
    };
    sources[src.key] = src;
    facts.push({
      text: `${q.text} ${text}`.replace(/\s+/g, ' ').trim(),
      context: ['Answer to a question on the draft'],
      sections: [],
      sources: [src.key],
      // People answer after the draft is written, so their word is the later one.
      at: new Date(new Date(day || 0).getTime() + 1000 + n).toISOString(),
      correction: false,
    });
  }
  return { facts, sources, needsEvidence };
}
