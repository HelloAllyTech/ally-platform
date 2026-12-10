import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { randomUUID } from 'crypto';
import { DataSource } from 'typeorm';
import { AiService } from 'src/ai/service/ai.service';
import { usageContext } from 'src/billing/context/usage-context';
import { UsageChannel, UsageKind } from 'src/billing/enum/billing.enum';
import { maskPersonalText } from 'src/knowledge-base/privacy/pii-scan';
import { LoggerService } from 'src/logger/logger.service';
import { AssistantCopilotAccessService } from './assistant-copilot-access.service';
import { AssistantCopilotKnowledgeService } from './assistant-copilot-knowledge.service';
import { AssistantCopilotMeteringService } from './assistant-copilot-metering.service';
import { ConfigRegistryService } from './config-registry.service';
import { notWaitingPassages } from 'src/knowledge-base/book/waiting-passages';

/** B10's limits: how many questions are offered, from how much of the source. */
export const FIRST_WIN_LIMITS = {
  questions: 3,
  /** Passages read to write the questions from: the first ready ones of the newest source. */
  passages: 12,
  passageChars: 700,
} as const;

export interface FirstWinSource {
  id: string;
  title: string;
  status: string;
}

export interface FirstWinView {
  /** The newest source, or null when the assistant has none yet. */
  source: FirstWinSource | null;
  /** Passages ready to answer from, out of all read so far: "Still reading: 12 of 40". */
  progress: { ready: number; total: number } | null;
  /** Questions the ready passages can answer, each with the passage it came from. */
  questions: { question: string; passageId: string | null }[];
}

/**
 * The first win during setup (book plan P5, story B10): right after the author adds a document,
 * a website or some text, three questions taken from their own material, which they can send to
 * the preview to see a real answer with the passage it came from.
 *
 * The questions come from the existing checkup question writer (ally-ai `checkup/questions`, the
 * likely-questions feature's writer; no new model call or prompt), fed the newest source's ready
 * passages instead of crawled facts, so it offers only what the source can already answer, even
 * while the rest is still being read. Writing them is behind the copilot's credits gate, and the
 * answer itself is an ordinary preview question, which the card says uses a little credit.
 */
@Injectable()
export class AssistantCopilotFirstWinService {
  private readonly logger = LoggerService.getInstance(
    AssistantCopilotFirstWinService.name,
  );

  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly access: AssistantCopilotAccessService,
    private readonly knowledge: AssistantCopilotKnowledgeService,
    private readonly metering: AssistantCopilotMeteringService,
    private readonly registry: ConfigRegistryService,
    private readonly ai: AiService,
  ) {}

  /** The newest source and how much of it is ready: free, polled while it is being read. */
  async status(chatbotId: string, userId: number): Promise<FirstWinView> {
    await this.access.assertMember(chatbotId, userId);
    const source = await this.newestSource(chatbotId);
    if (!source) return { source: null, progress: null, questions: [] };
    return { source, progress: await this.progress(source.id), questions: [] };
  }

  /** Three questions from the newest source's ready passages. Behind the credits gate. */
  async questions(chatbotId: string, userId: number): Promise<FirstWinView> {
    const reader = await this.access.assertMember(chatbotId, userId);
    const source = await this.newestSource(chatbotId);
    if (!source) return { source: null, progress: null, questions: [] };
    const progress = await this.progress(source.id);
    const passages = await this.readyPassages(source.id);
    if (!passages.length) return { source, progress, questions: [] };

    const creatorUserId = reader.chatbot.createdBy ?? null;
    // The same gate as a copilot turn: refused with no credits, before any model call.
    await this.metering.assertCanRun(
      chatbotId,
      creatorUserId,
      `first-win:${chatbotId}:${randomUUID()}`,
    );

    const values = await this.values(chatbotId, userId);
    try {
      const out = await usageContext.with(
        {
          chatbotId,
          channel: UsageChannel.OWNER,
          runKind: UsageKind.CHECKUP,
        },
        () =>
          this.ai.writeCheckupQuestions({
            business: String(nameOf(values.name) ?? source.title).slice(0, 120),
            audience: String(values.audience ?? '') || 'the people it serves',
            language: firstLanguage(values.languages),
            count: FIRST_WIN_LIMITS.questions,
            facts: passages.map((p) => ({
              id: p.id,
              section: p.section ?? '',
              text: p.text,
            })),
          }),
      );
      const known = new Set(passages.map((p) => p.id));
      const questions = (out.questions ?? [])
        .filter((q) => typeof q.question === 'string' && q.question.trim())
        .slice(0, FIRST_WIN_LIMITS.questions)
        .map((q) => ({
          question: q.question.trim().slice(0, 300),
          passageId: (q.fact_ids ?? []).find((id) => known.has(id)) ?? null,
        }));
      return { source, progress, questions };
    } catch (error) {
      // No questions is a real answer: the card still lets the author ask their own.
      this.logger.warn(
        `First win ${chatbotId}: questions could not be written: ${error instanceof Error ? error.name : 'error'}`,
      );
      return { source, progress, questions: [] };
    }
  }

  /** The passage an answer cited, masked, for the "where this came from" line. */
  async passage(chatbotId: string, userId: number, chunkId: string) {
    await this.access.assertMember(chatbotId, userId);
    return this.knowledge.readChunk(chatbotId, chunkId);
  }

  // ── pieces ─────────────────────────────────────────────────────────────

  private async newestSource(
    chatbotId: string,
  ): Promise<FirstWinSource | null> {
    const [row] = await this.dataSource.query(
      `SELECT d.id, d.title, d.status
         FROM kb_documents d
        WHERE d.archived_at IS NULL AND ${notWaitingPassages('d')}
          AND (d.owner_chatbot_id = $1 OR d.id IN (
               SELECT document_id FROM chatbot_documents WHERE chatbot_id = $1))
          AND (d.pii_review IS NULL OR d.pii_review <> 'needs_review')
        ORDER BY d."createdAt" DESC
        LIMIT 1`,
      [chatbotId],
    );
    return row
      ? {
          id: row.id,
          title: maskPersonalText(String(row.title ?? '')),
          status: row.status,
        }
      : null;
  }

  private async progress(
    documentId: string,
  ): Promise<{ ready: number; total: number }> {
    const [row] = await this.dataSource.query(
      `SELECT count(*) FILTER (WHERE upload_status = 'success')::int AS ready,
              count(*)::int AS total
         FROM kb_document_chunks
        WHERE document_id = $1 AND state = 'live'`,
      [documentId],
    );
    return { ready: Number(row?.ready ?? 0), total: Number(row?.total ?? 0) };
  }

  /** Passages already indexed (so the preview can answer from them), first ones first. */
  private async readyPassages(documentId: string) {
    const rows: Record<string, any>[] = await this.dataSource.query(
      `SELECT id, section_path, text
         FROM kb_document_chunks
        WHERE document_id = $1 AND state = 'live' AND upload_status = 'success'
          AND length(text) > 80
        ORDER BY chunk_index ASC
        LIMIT $2`,
      [documentId, FIRST_WIN_LIMITS.passages],
    );
    return rows.map((row) => ({
      id: String(row.id),
      section: row.section_path ? maskPersonalText(row.section_path) : null,
      text: maskPersonalText(String(row.text ?? '')).slice(
        0,
        FIRST_WIN_LIMITS.passageChars,
      ),
    }));
  }

  private async values(
    chatbotId: string,
    userId: number,
  ): Promise<Record<string, unknown>> {
    try {
      const snapshot = await this.registry.snapshot(chatbotId, userId);
      return Object.fromEntries(snapshot.fields.map((f) => [f.name, f.value]));
    } catch {
      return {};
    }
  }
}

/** The bot's name, from the Name lever's `{ name, nameInChat }` (Good Bots phase 1). */
function nameOf(value: unknown): string | null {
  const name =
    value && typeof value === 'object'
      ? (value as { name?: unknown }).name
      : value;
  return typeof name === 'string' && name.trim() ? name : null;
}

function firstLanguage(value: unknown): string {
  return Array.isArray(value) && typeof value[0] === 'string' ? value[0] : 'en';
}
