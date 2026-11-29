import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import {
  KbBookService,
  SemanticHit,
} from '../../knowledge-base/book/kb-book.service';
import { Chatbot } from '../entity/chatbot.entity';
import { ChatbotAnswerMode } from '../enum/chatbot.enum';
import { ChatbotSettingsService } from '../service/chatbot-settings.service';

/**
 * ally-ai's own defaults (`KNOWLEDGE_AGENT` in `app/core/config.py`), used only when the
 * assistant's settings leave a value out. Mirrored for display; never written anywhere.
 */
const ALLY_AI_DEFAULTS = {
  similarityBand: 0.08,
  maxPassages: 8,
  maxContextTokens: 3000,
} as const;

export type TesterDecision = 'answers' | 'declines' | 'general' | 'unknown';
export type TesterReason =
  | 'above_threshold'
  | 'below_threshold'
  | 'no_hits'
  | 'general_allowed'
  | 'meaning_paused'
  | 'meaning_unavailable';

export interface TesterHit extends SemanticHit {
  rank: number;
  /** At or above the decline threshold: strong enough to answer from. */
  strongEnough: boolean;
  /** Among the passages the answer would read and cite. */
  cited: boolean;
}

export interface TesterResult {
  question: string;
  decision: TesterDecision;
  reason: TesterReason;
  topSimilarity: number | null;
  thresholds: {
    minSimilarity: number;
    declineSimilarity: number;
    similarityBand: number;
    maxPassages: number;
  };
  answerMode: string;
  meaning: 'on' | 'paused' | 'unavailable' | 'off';
  hits: TesterHit[];
}

/**
 * The retrieval tester (assistant book P8, story K8): type a question, see which passages the
 * assistant would answer from, their scores and chapters, and whether it would answer or decline.
 *
 * It reads the assistant's own retrieval settings and mirrors ally-ai's first gate (decline when
 * the best passage is under the decline threshold, unless general answers are allowed) and its
 * passage selection (a band below the best hit, a count cap and a token budget). It is an estimate:
 * the answering path may also translate the question and read neighbouring passages, and the
 * model can still decline. No model is called; the only spend is the same meaning search as the
 * book's search box, and with no credits it says so instead of guessing. Nothing is written.
 */
@Injectable()
export class KnowledgeTesterService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly book: KbBookService,
    private readonly settings: ChatbotSettingsService,
  ) {}

  async test(chatbotId: string, question: string): Promise<TesterResult> {
    const chatbot = await this.dataSource
      .getRepository(Chatbot)
      .findOne({ where: { id: chatbotId } });
    if (!chatbot || chatbot.archivedAt) {
      throw new NotFoundException('Chatbot not found');
    }
    const effective = await this.settings.getForChatbot(chatbot);
    const r = effective.retrieval;
    const thresholds = {
      minSimilarity: r.minSimilarity,
      declineSimilarity: r.declineSimilarity,
      similarityBand: r.similarityBand ?? ALLY_AI_DEFAULTS.similarityBand,
      maxPassages: r.maxPassages ?? ALLY_AI_DEFAULTS.maxPassages,
    };
    const maxContextTokens =
      r.maxContextTokens ?? ALLY_AI_DEFAULTS.maxContextTokens;
    const answerMode = chatbot.answerMode ?? ChatbotAnswerMode.DOCUMENTS_ONLY;
    const q = String(question ?? '')
      .trim()
      .slice(0, 2000);
    const { hits, meaning } = await this.book.semanticHits(chatbotId, q, {
      limit: r.topK,
      minSimilarity: r.minSimilarity,
    });
    return decide({
      question: q,
      hits,
      meaning,
      answerMode,
      thresholds,
      maxContextTokens,
    });
  }
}

/** The decision and the cited passages, from ranked hits. Pure, for tests. */
export function decide(input: {
  question: string;
  hits: SemanticHit[];
  meaning: TesterResult['meaning'];
  answerMode: string;
  thresholds: TesterResult['thresholds'];
  maxContextTokens: number;
}): TesterResult {
  const { hits, thresholds } = input;
  const general = input.answerMode === ChatbotAnswerMode.DOCUMENTS_AND_GENERAL;
  const top = hits.length ? hits[0].similarity : null;
  const cited = new Set(
    selectPassages(hits, {
      band: thresholds.similarityBand,
      maxPassages: thresholds.maxPassages,
      maxContextTokens: input.maxContextTokens,
    }).map((h) => h.chunkId),
  );
  let decision: TesterDecision;
  let reason: TesterReason;
  if (input.meaning === 'paused' || input.meaning === 'unavailable') {
    decision = 'unknown';
    reason =
      input.meaning === 'paused' ? 'meaning_paused' : 'meaning_unavailable';
  } else if (top !== null && top >= thresholds.declineSimilarity) {
    decision = 'answers';
    reason = 'above_threshold';
  } else if (general) {
    decision = 'general';
    reason = 'general_allowed';
  } else {
    decision = 'declines';
    reason = hits.length ? 'below_threshold' : 'no_hits';
  }
  const answering = decision === 'answers' || decision === 'general';
  return {
    question: input.question,
    decision,
    reason,
    topSimilarity: top,
    thresholds,
    answerMode: input.answerMode,
    meaning: input.meaning,
    hits: hits.map((h, i) => ({
      ...h,
      rank: i + 1,
      strongEnough: h.similarity >= thresholds.declineSimilarity,
      // A declined question reads nothing; a general answer still reads what cleared the floor.
      cited: answering && cited.has(h.chunkId),
    })),
  };
}

/** ally-ai `_select_passages`, v1 form: a band below the best hit, a count cap, a token budget. */
export function selectPassages(
  hits: SemanticHit[],
  options: { band: number; maxPassages: number; maxContextTokens: number },
): SemanticHit[] {
  if (!hits.length) return [];
  const best = hits[0].similarity;
  const banded = hits.filter((h) => h.similarity >= best - options.band);
  const selected: SemanticHit[] = [];
  let budget = options.maxContextTokens;
  for (const hit of banded.slice(0, options.maxPassages)) {
    const tokens =
      hit.tokenCount || Math.max(1, Math.floor(hit.text.length / 4));
    if (selected.length && tokens > budget) break;
    selected.push(hit);
    budget -= tokens;
  }
  return selected;
}
