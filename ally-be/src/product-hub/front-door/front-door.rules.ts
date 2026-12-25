import { createHash } from 'crypto';
import type { IdeaState } from '../capture/capture.constants';
import { contentWords } from '../capture/capture.rules';
import {
  BASE_COMPOSER_LABELS,
  FRONT_DOOR_LIMITS,
  type ComposerLabel,
} from './front-door.constants';

/**
 * Pure rules of the front door (chunk 10c). The visibility rule is PRD principle 10: the Hub
 * answers only from what the asker could open themselves.
 */

export interface IdeaFactsForSight {
  ownerUserId: number;
  state: IdeaState;
  /** The asker holds, or answered, a question on this idea (Needs you shows them the card). */
  askerOnCard: boolean;
}

export interface Asker {
  userId: number;
  /** Settings' product owner sees every idea (PRD §10.5). */
  isProductOwner: boolean;
}

/**
 * Who may see an idea: its author, the product owner, a person a question on it was passed to,
 * and, once it is an Opportunity, everyone with the Hub (the Roadmap feed). A private idea (any
 * other state) is seen by nobody else.
 */
export function canSeeIdea(asker: Asker, idea: IdeaFactsForSight): boolean {
  if (idea.ownerUserId === asker.userId) return true;
  if (asker.isProductOwner) return true;
  // Revamp R6 (owner, 12-11): an idea In interview is team-wide, like its draft PRD.
  if (idea.state === 'opportunity' || idea.state === 'in_interview')
    return true;
  return idea.askerOnCard;
}

/** The same rule as SQL over `product_hub_ideas i` ($asker = user id, $po = is product owner). */
export function visibleIdeaSql(asker: string, po: string): string {
  return `(i."ownerUserId" = ${asker} OR ${po} OR i."state" IN ('opportunity', 'in_interview')
    OR EXISTS (SELECT 1 FROM "product_hub_interview_questions" vq
                WHERE vq."ideaId" = i."id"
                  AND (vq."holderUserId" = ${asker} OR vq."answeredByUserId" = ${asker})))`;
}

/** The input hash the decision log keeps (never the words themselves). */
export function inputHash(words: string): string {
  return createHash('sha256').update(words.trim().toLowerCase()).digest('hex');
}

export interface ClassifierReading {
  label: ComposerLabel;
  /** What the model said, before the threshold (null when no model answered). */
  modelLabel: ComposerLabel | null;
  confidence: number | null;
}

/**
 * Checks the classifier's JSON: a label from the fixed set and a confidence in [0, 1]. Anything
 * else, or a confidence below the bar, reads as a question (PRD §10.1). `allowed` is the set the
 * classifier was offered: `broken` counts only while the Hub's bug setting is on (chunk 10l).
 */
export function readClassifier(
  text: string | null,
  allowed: readonly ComposerLabel[] = BASE_COMPOSER_LABELS,
): ClassifierReading {
  let parsed: unknown = null;
  try {
    parsed = text ? JSON.parse(text) : null;
  } catch {
    // Chunk 10q, Gemini: the JSON can come fenced (```json … ```) or with words around it.
    const m = /\{[\s\S]*\}/.exec(text ?? '');
    try {
      parsed = m ? JSON.parse(m[0]) : null;
    } catch {
      parsed = null;
    }
  }
  const obj = (parsed ?? {}) as { label?: unknown; confidence?: unknown };
  const label = allowed.includes(obj.label as ComposerLabel)
    ? (obj.label as ComposerLabel)
    : null;
  const raw = Number(obj.confidence);
  const confidence =
    Number.isFinite(raw) && raw >= 0 && raw <= 1
      ? Math.round(raw * 1000) / 1000
      : null;
  if (!label || confidence === null) {
    return { label: 'question', modelLabel: label, confidence };
  }
  return {
    label: confidence < FRONT_DOOR_LIMITS.MIN_CONFIDENCE ? 'question' : label,
    modelLabel: label,
    confidence,
  };
}

/** An `OPP-` code in the query, normalised (`opp 142` → `OPP-0142`). */
export function oppCodeIn(query: string): string | null {
  const m = /\bopp[-\s]?(\d{1,6})\b/i.exec(query);
  if (!m) return null;
  return `OPP-${m[1].padStart(4, '0')}`;
}

export interface SearchCandidate {
  kind: 'idea' | 'opportunity' | 'old_roadmap';
  id: string;
  title: string;
  /** Text the score reads: title, words or summary, locked pieces' evidence. */
  text: string;
  code: string | null;
  /**
   * The old Roadmap row's id when this candidate is an old Roadmap bug report (type 'bug'), so the
   * admin can tag it Bug and open the Hub's bug page for it; null otherwise.
   */
  bugReportId?: string | null;
}

/**
 * Scores candidates in code (chunk 04's content words): an exact code first, then title hits,
 * then shared content words. Only candidates the asker may see ever reach this.
 */
export function rankSearch(
  query: string,
  candidates: SearchCandidate[],
): (SearchCandidate & { score: number })[] {
  const code = oppCodeIn(query);
  const words = contentWords(query);
  const ql = query.trim().toLowerCase();
  const out: (SearchCandidate & { score: number })[] = [];
  for (const c of candidates) {
    let score = 0;
    if (code && c.code && c.code.toUpperCase() === code) score += 10;
    if (ql.length >= 3 && c.title.toLowerCase().includes(ql)) score += 3;
    const theirs = contentWords(`${c.title} ${c.text}`);
    const titleWords = contentWords(c.title);
    let shared = 0;
    let inTitle = 0;
    for (const w of words) {
      if (theirs.has(w)) shared += 1;
      if (titleWords.has(w)) inTitle += 1;
    }
    if (words.size)
      score +=
        (2 * shared) / (words.size + Math.min(theirs.size, 40)) + inTitle * 0.5;
    if (score <= 0.05) continue;
    out.push({ ...c, score: Math.round(score * 1000) / 1000 });
  }
  return out
    .sort((a, b) => b.score - a.score)
    .slice(0, FRONT_DOOR_LIMITS.SEARCH_RESULTS);
}

export interface Citation {
  kind: 'idea' | 'opportunity' | 'document' | 'old_roadmap' | 'needs_you';
  id: string;
  label: string;
  /** The admin path the link opens. */
  path: string;
}

/**
 * Keeps only citations the run actually read (each read tool records what it returned), so an
 * answer can't link to something it never saw, or something the asker can't open.
 */
export function keepSeenCitations(
  claimed: unknown,
  seen: Map<string, Citation>,
): Citation[] {
  if (!Array.isArray(claimed)) return [];
  const out: Citation[] = [];
  const used = new Set<string>();
  for (const c of claimed) {
    const ref = typeof c === 'string' ? c : (c as { ref?: unknown })?.ref;
    if (typeof ref !== 'string') continue;
    const hit = seen.get(ref);
    if (!hit || used.has(ref)) continue;
    used.add(ref);
    out.push(hit);
    if (out.length >= FRONT_DOOR_LIMITS.CITATIONS_MAX) break;
  }
  return out;
}

/** The ref a read tool hands the model for a source, and the agent cites back. */
export const refOf = (kind: Citation['kind'], id: string) => `${kind}:${id}`;

/** Admin paths (the admin's `hubPath`). */
export const hubPaths = {
  idea: (id: string) => `/product-hub/ideas/${id}`,
  note: (id: string) => `/product-hub/notes/${id}`,
  opportunity: (code: string) => `/product-hub/roadmap/${code}`,
  document: (code: string, pieceKey: string) =>
    `/product-hub/roadmap/${code}/documents/${pieceKey}`,
  needsYou: () => `/product-hub/needs-you`,
  /** A filed bug report, by its Roadmap report id (chunk 10l: the Hub's Bugs finds its bug). */
  bugReport: (reportId: string) => `/product-hub/bugs/report/${reportId}`,
} as const;
