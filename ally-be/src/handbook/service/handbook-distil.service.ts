import { Injectable } from '@nestjs/common';
import { LlmCompletionService } from 'src/llm-agent/service/llm-completion.service';
import { LlmTask } from 'src/learn/enum/llm-task.enum';
import {
  HANDBOOK_DISTIL_CHUNK_CONCURRENCY,
  HANDBOOK_DISTIL_MAX_OUTPUT_TOKENS,
  HANDBOOK_DISTIL_TASK_ID,
  HANDBOOK_NOTE_MAX_WORDS,
  HANDBOOK_NOTE_MIN_WORDS,
  HANDBOOK_NOTES_PER_CHUNK_MAX,
} from '../constants/handbook.constants';
import {
  buildDistilUserPrompt,
  HANDBOOK_DISTIL_SYSTEM,
} from '../constants/handbook-distil.prompt';
import { HandbookLevel, HandbookNoteKind } from '../enum/handbook.enum';
import { Chunk } from '../util/chunk.util';
import {
  buildSourceIndex,
  copiesSource,
  referencesSource,
  wordsOf,
} from '../util/no-copy.util';

export interface DistilledPoint {
  kind: HandbookNoteKind;
  text: string;
  topic: string;
  level: HandbookLevel;
}

export interface DistilStats {
  chunks: number;
  /** Chunks whose model reply could not be used (after one retry). */
  skippedChunks: number;
  droppedCopy: number;
  droppedSourceReference: number;
  droppedShape: number;
  tokensIn: number;
  tokensOut: number;
}

const KINDS = new Set<string>(Object.values(HandbookNoteKind));
const LEVELS = new Set<string>(Object.values(HandbookLevel));

/** Pull the JSON object out of a model reply, tolerating code fences and stray prose. */
export function parsePoints(raw: string): unknown[] | null {
  const trimmed = raw.trim().replace(/^```(?:json)?\s*|\s*```$/g, '');
  const attempt = (s: string): unknown[] | null => {
    try {
      const parsed = JSON.parse(s) as { points?: unknown };
      return Array.isArray(parsed?.points) ? parsed.points : null;
    } catch {
      return null;
    }
  };
  const direct = attempt(trimmed);
  if (direct) return direct;
  const start = trimmed.indexOf('{');
  const end = trimmed.lastIndexOf('}');
  return start >= 0 && end > start
    ? attempt(trimmed.slice(start, end + 1))
    : null;
}

/**
 * Chunk text in, paraphrased key points out (plans/book-ai §5).
 *
 * The chunk text is sent to the model and never kept: not here, not in a log, not in the usage row
 * (`llm_usage` stores token counts only). After the model answers, every point passes the no-copy
 * guard against its own chunk and a source-reference filter, so a point that lifts wording or
 * points at "the author" never reaches the database.
 */
@Injectable()
export class HandbookDistilService {
  constructor(private readonly llm: LlmCompletionService) {}

  async distil(
    chunks: Chunk[],
    ctx: { handbookId: string },
  ): Promise<{ points: DistilledPoint[]; stats: DistilStats }> {
    const stats: DistilStats = {
      chunks: chunks.length,
      skippedChunks: 0,
      droppedCopy: 0,
      droppedSourceReference: 0,
      droppedShape: 0,
      tokensIn: 0,
      tokensOut: 0,
    };
    const results: DistilledPoint[][] = new Array(chunks.length);

    let next = 0;
    const worker = async () => {
      while (next < chunks.length) {
        const i = next++;
        results[i] = await this.distilChunk(chunks[i], ctx, stats);
      }
    };
    await Promise.all(
      Array.from(
        { length: Math.min(HANDBOOK_DISTIL_CHUNK_CONCURRENCY, chunks.length) },
        worker,
      ),
    );

    return { points: results.flat(), stats };
  }

  private async distilChunk(
    chunk: Chunk,
    ctx: { handbookId: string },
    stats: DistilStats,
  ): Promise<DistilledPoint[]> {
    let raw: unknown[] | null = null;
    for (let attempt = 0; attempt < 2 && !raw; attempt++) {
      try {
        const res = await this.llm.complete({
          taskId: HANDBOOK_DISTIL_TASK_ID,
          task: LlmTask.HANDBOOK_DISTIL,
          system: HANDBOOK_DISTIL_SYSTEM,
          prompt: buildDistilUserPrompt(chunk.text, chunk.heading),
          maxTokens: HANDBOOK_DISTIL_MAX_OUTPUT_TOKENS,
          jsonMode: true,
          // Ids only. Nothing that could identify a document.
          usageMetadata: { handbookId: ctx.handbookId },
        });
        stats.tokensIn += res.usage.inputTokens;
        stats.tokensOut += res.usage.outputTokens;
        raw = parsePoints(res.text);
      } catch {
        // The message could echo the passage, so it is neither logged nor kept.
        raw = null;
      }
    }
    if (!raw) {
      stats.skippedChunks += 1;
      return [];
    }
    return this.screen(raw, chunk, stats);
  }

  /** Validate shape, drop source references and copied wording, cap and de-duplicate. */
  private screen(
    raw: unknown[],
    chunk: Chunk,
    stats: DistilStats,
  ): DistilledPoint[] {
    const index = buildSourceIndex(chunk.text);
    const seen = new Set<string>();
    const kept: DistilledPoint[] = [];

    for (const item of raw) {
      const p = item as Record<string, unknown>;
      const text =
        typeof p?.text === 'string' ? p.text.replace(/\s+/g, ' ').trim() : '';
      const words = wordsOf(text).length;
      if (words < HANDBOOK_NOTE_MIN_WORDS || words > HANDBOOK_NOTE_MAX_WORDS) {
        stats.droppedShape += 1;
        continue;
      }
      if (referencesSource(text)) {
        stats.droppedSourceReference += 1;
        continue;
      }
      if (copiesSource(text, index)) {
        stats.droppedCopy += 1;
        continue;
      }
      const key = wordsOf(text).join(' ');
      if (seen.has(key)) continue;
      seen.add(key);

      const kind =
        typeof p.kind === 'string' && KINDS.has(p.kind) ? p.kind : 'claim';
      const level =
        typeof p.level === 'string' && LEVELS.has(p.level)
          ? p.level
          : 'beginner';
      const topic =
        typeof p.topic === 'string'
          ? p.topic.replace(/\s+/g, ' ').trim().slice(0, 120)
          : '';
      kept.push({
        kind: kind as HandbookNoteKind,
        text,
        topic,
        level: level as HandbookLevel,
      });
      if (kept.length >= HANDBOOK_NOTES_PER_CHUNK_MAX) break;
    }
    return kept;
  }
}
