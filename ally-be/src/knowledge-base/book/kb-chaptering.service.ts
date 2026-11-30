import { Injectable, Optional } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { LlmTask } from 'src/learn/enum/llm-task.enum';
import { LlmCompletionService } from 'src/llm-agent/service/llm-completion.service';
import { LoggerService } from 'src/logger/logger.service';
import {
  KNOWLEDGE_BOOK_CHAPTERING_SYSTEM,
  renderPrompt,
} from 'src/prompt/contracts';
import { PromptSharedService } from 'src/prompt/service/prompt-shared.service';
import { KbChapter } from '../entity/kb-chapter.entity';
import { KbDocument } from '../entity/kb-document.entity';
import { KbChunkState } from '../enum/knowledge-base.enum';
import { KnowledgeReviewService } from '../privacy/knowledge-review.service';
import { carriesPersonalData, maskPersonalData } from '../privacy/pii-scan';
import { isBoilerplate } from './boilerplate';
import {
  MAX_UNPLACED_SHARE,
  ProposedChapter,
  assignPassages,
  unplacedShare,
} from './chapter-assign';
import { detectLanguage, fallbackTitle } from './script-language';

/** The AI task registry row (src/llm/constants/ai-task-registry.constants.ts). */
export const CHAPTERING_TASK_ID = 'knowledge-book-chaptering';
/** Passages sent per call: coverage failed most on long pages (P0: 28 of 66 left out). */
export const CHAPTERING_BATCH = 40;
/** Each passage is cut to this for the model (P0 prototype). */
export const PASSAGE_CHARS = 500;
/** Existing chapters offered for reuse. */
const MAP_LIMIT = 80;

export interface ChapterRow {
  id: string;
  chunkIndex: number;
  text: string;
  textHash: string;
}

/** The data behind the after-upload summary (K1, K3). */
export interface ChapteringSummary {
  language: string;
  chunks: number;
  boilerplate: number;
  newChapters: Array<{
    id: string;
    title: string;
    description: string;
    chunks: number;
  }>;
  reusedChapters: Array<{ id: string; title: string; chunks: number }>;
  /** True when the model was not used (it failed): one chapter for the document. */
  fallback: boolean;
  unplacedByModel: number;
  titlesRefused: number;
}

/**
 * Chaptering for the assistant book (plan phase P2), the step between chunking and embedding.
 *
 * What the P0 prototype made binding:
 *  - the model only NAMES and DESCRIBES chapters; code assigns every passage, merges small
 *    chapters and validates (`chapter-assign.ts`), because the model left a third of the
 *    passages out of long pages;
 *  - website footers and navigation are taken out first (`boilerplate.ts`);
 *  - the language comes from the script, in code, and is passed to the model;
 *  - the book's existing chapter map is in the prompt, so titles stay stable as it grows;
 *  - every passage is masked (regex patterns and the names scan, D5), and a title or description
 *    carrying any value found is refused (K11): the regex patterns do not cover names, and the
 *    model keeping names out was behaviour, not a guarantee.
 *
 * Never fails the ingest: if the model is down, the document becomes one chapter.
 */
@Injectable()
export class KbChapteringService {
  private readonly logger = LoggerService.getInstance(KbChapteringService.name);

  constructor(
    private readonly dataSource: DataSource,
    @Optional() private readonly llm?: LlmCompletionService,
    @Optional() private readonly prompts?: PromptSharedService,
    @Optional() private readonly review?: KnowledgeReviewService,
  ) {}

  /** The assistant whose book a document is filed in: its owner, when the flag is on. */
  async bookOwnerFor(
    document: Pick<KbDocument, 'id' | 'ownerChatbotId'>,
  ): Promise<string | null> {
    const rows: Array<{ id: string }> = await this.dataSource.query(
      `SELECT c.id FROM chatbots c
        WHERE c.knowledge_book = true
          AND c.id = COALESCE($2::uuid,
            (SELECT chatbot_id FROM chatbot_documents WHERE document_id = $1
              ORDER BY "createdAt" LIMIT 1))`,
      [document.id, document.ownerChatbotId ?? null],
    );
    return rows[0]?.id ?? null;
  }

  /**
   * File one document's chunks into the assistant's chapters. Writes `chapter_id` (and the
   * boilerplate state) on the rows and returns the after-upload summary.
   */
  async chapterDocument(
    chatbotId: string,
    document: Pick<KbDocument, 'id' | 'title' | 'language' | 'sourceUrl'>,
    rows: ChapterRow[],
    // Assistant book P9: a live regroup builds a NEW map beside the live one. Its chapters are
    // made `staged`, and the map offered for reuse is the staged one it is building (never the
    // live map it replaces). Everything else: the live map, as before.
    options: { mapState?: 'live' | 'staged' } = {},
  ): Promise<ChapteringSummary> {
    const mapState = options.mapState ?? 'live';
    const repeats = await this.repeatedElsewhere(chatbotId, document.id, rows);
    const fromWeb = Boolean(document.sourceUrl);
    const boiler = new Set(
      rows
        .filter((r) => isBoilerplate(r.text, r.textHash, fromWeb, repeats))
        .map((r) => r.id),
    );
    // Never everything: a page that is only chrome still needs a chapter for what it says.
    if (boiler.size === rows.length) boiler.clear();
    const content = rows.filter((r) => !boiler.has(r.id));

    const language = detectLanguage(content.map((r) => r.text));
    const existing = await this.dataSource.getRepository(KbChapter).find({
      where: { chatbotId, state: mapState },
      order: { position: 'ASC' },
      take: MAP_LIMIT,
    });

    const names = await this.namesIn(content.map((r) => r.text).join('\n'));
    const masked = content.map((r) =>
      maskPersonalData(r.text, names).slice(0, PASSAGE_CHARS),
    );

    let proposed: ProposedChapter[] | null = null;
    let fallback = false;
    try {
      proposed = await this.propose(masked, language, existing);
    } catch (error) {
      this.logger.warn(
        `Chaptering model unavailable for document ${document.id}: ${
          error instanceof Error ? error.message : 'unknown error'
        }`,
      );
    }
    if (!proposed?.length) {
      fallback = true;
      proposed = [
        {
          title: document.title || fallbackTitle(language, 1),
          description: '',
          passages: masked.map((_, i) => i),
        },
      ];
    }

    const assignment = assignPassages(
      content.map((r) => r.text),
      proposed,
    );

    // K11: refuse any title or description carrying personal data.
    let refused = 0;
    let position = existing.reduce((n, c) => Math.max(n, c.position), -1) + 1;
    const byId = new Map(existing.map((c) => [c.id, c]));
    const saved: KbChapter[] = [];
    for (const c of assignment.chapters) {
      const reuse = c.existingId ? byId.get(c.existingId) : undefined;
      if (reuse) {
        saved.push(reuse);
        continue;
      }
      let title = c.title.trim().slice(0, 120);
      let description = (c.description ?? '').trim().slice(0, 400);
      if (carriesPersonalData(title, names)) {
        refused += 1;
        title = fallbackTitle(language, position + 1);
      }
      if (carriesPersonalData(description, names)) {
        refused += 1;
        description = '';
      }
      // The same title already in the book is the same chapter (stable map).
      const same = existing.find(
        (e) => e.title.toLowerCase() === title.toLowerCase(),
      );
      if (same) {
        saved.push(same);
        continue;
      }
      const chapter = await this.dataSource.getRepository(KbChapter).save(
        this.dataSource.getRepository(KbChapter).create({
          chatbotId,
          title,
          description,
          language,
          position: position++,
          state: mapState,
        }),
      );
      existing.push(chapter);
      saved.push(chapter);
    }

    // Write the chapter of every content chunk; boilerplate goes with its neighbour's chapter
    // (it keeps a chapter, as every chunk must) but is never indexed or searched.
    const chapterOfRow = new Map<string, string>();
    content.forEach((r, i) =>
      chapterOfRow.set(r.id, saved[assignment.chapterOf[i]].id),
    );
    let lastChapter = saved[0].id;
    for (const r of [...rows].sort((a, b) => a.chunkIndex - b.chunkIndex)) {
      if (chapterOfRow.has(r.id)) lastChapter = chapterOfRow.get(r.id)!;
      else chapterOfRow.set(r.id, lastChapter);
    }
    const ids = [...chapterOfRow.keys()];
    const chapterIds = ids.map((id) => chapterOfRow.get(id)!);
    await this.dataSource.query(
      `UPDATE kb_document_chunks c SET chapter_id = v.chapter_id::uuid
         FROM unnest($1::uuid[], $2::text[]) AS v(id, chapter_id)
        WHERE c.id = v.id`,
      [ids, chapterIds],
    );
    if (boiler.size) {
      await this.dataSource.query(
        `UPDATE kb_document_chunks SET state = $2 WHERE id = ANY($1::uuid[])`,
        [[...boiler], KbChunkState.BOILERPLATE],
      );
    }

    const counts = new Map<string, number>();
    for (const r of content) {
      const id = chapterOfRow.get(r.id)!;
      counts.set(id, (counts.get(id) ?? 0) + 1);
    }
    const preexisting = new Set(byId.keys());
    const unique = [...new Map(saved.map((c) => [c.id, c])).values()];
    return {
      language,
      chunks: content.length,
      boilerplate: boiler.size,
      newChapters: unique
        .filter((c) => !preexisting.has(c.id))
        .map((c) => ({
          id: c.id,
          title: c.title,
          description: c.description,
          chunks: counts.get(c.id) ?? 0,
        })),
      reusedChapters: unique
        .filter((c) => preexisting.has(c.id))
        .map((c) => ({
          id: c.id,
          title: c.title,
          chunks: counts.get(c.id) ?? 0,
        })),
      fallback,
      unplacedByModel: assignment.unplacedByModel,
      titlesRefused: refused,
    };
  }

  /** How many of the assistant's OTHER documents already hold each passage (by hash). */
  private async repeatedElsewhere(
    chatbotId: string,
    documentId: string,
    rows: ChapterRow[],
  ): Promise<Map<string, number>> {
    if (!rows.length) return new Map();
    const found: Array<{ text_hash: string; n: string }> =
      await this.dataSource.query(
        `SELECT c.text_hash, count(DISTINCT c.document_id) AS n
         FROM kb_document_chunks c
         JOIN chatbot_documents cd ON cd.document_id = c.document_id AND cd.chatbot_id = $1
        WHERE c.text_hash = ANY($3::text[]) AND c.document_id <> $2
        GROUP BY c.text_hash`,
        [chatbotId, documentId, [...new Set(rows.map((r) => r.textHash))]],
      );
    return new Map(found.map((f) => [f.text_hash, Number(f.n)]));
  }

  private async namesIn(text: string): Promise<string[]> {
    try {
      return (await this.review?.findNames(text)) ?? [];
    } catch {
      return [];
    }
  }

  /**
   * The model's chapters for the masked passages, in batches, with the map growing between them
   * so a long document's later batches reuse its earlier chapters. One retry of a batch that left
   * more than MAX_UNPLACED_SHARE of its passages out; code places the rest either way.
   */
  private async propose(
    masked: string[],
    language: string,
    existing: KbChapter[],
  ): Promise<ProposedChapter[]> {
    if (!this.llm) throw new Error('no model is wired');
    const template =
      (await this.prompts?.getPromptByCode(
        KNOWLEDGE_BOOK_CHAPTERING_SYSTEM.code,
      )) ?? '';
    if (!template.trim()) throw new Error('the chaptering prompt is missing');
    const out: ProposedChapter[] = [];
    for (let start = 0; start < masked.length; start += CHAPTERING_BATCH) {
      const batch = masked.slice(start, start + CHAPTERING_BATCH);
      const map = [
        ...existing.map((c) => ({
          id: c.id,
          title: c.title,
          description: c.description,
        })),
        ...out.map((c, i) => ({
          id: `new-${i}`,
          title: c.title,
          description: c.description,
        })),
      ];
      let chapters = await this.callOnce(template, language, map, batch);
      if (unplacedShare(batch.length, chapters) > MAX_UNPLACED_SHARE) {
        chapters = await this.callOnce(template, language, map, batch);
      }
      for (const c of chapters) {
        const passages = c.passages.map((p) => p + start);
        const sameNew = c.existingId?.startsWith('new-')
          ? out[Number(c.existingId.slice(4))]
          : undefined;
        if (sameNew) sameNew.passages.push(...passages);
        else out.push({ ...c, passages });
      }
    }
    return out;
  }

  private async callOnce(
    template: string,
    language: string,
    map: Array<{ id: string; title: string; description: string }>,
    passages: string[],
  ): Promise<ProposedChapter[]> {
    const result = await this.llm!.complete({
      taskId: CHAPTERING_TASK_ID,
      task: LlmTask.KNOWLEDGE_BOOK_CHAPTERING,
      promptCode: KNOWLEDGE_BOOK_CHAPTERING_SYSTEM.code,
      system: renderPrompt(KNOWLEDGE_BOOK_CHAPTERING_SYSTEM, template, {
        language,
        existing_chapters: map.length
          ? map
              .map(
                (c) =>
                  `- id ${c.id}: ${c.title}${c.description ? ` (${c.description})` : ''}`,
              )
              .join('\n')
          : '(none yet)',
      }),
      prompt: passages.map((p, i) => `[${i}] ${p}`).join('\n\n'),
      maxTokens: 1500,
      temperature: 0,
      jsonMode: true,
      timeoutMs: 60_000,
    });
    const parsed = JSON.parse(result.text || '{}') as { chapters?: unknown };
    if (!Array.isArray(parsed.chapters))
      throw new Error('no chapters in the answer');
    const known = new Set(map.map((c) => c.id));
    return parsed.chapters
      .filter(
        (c): c is Record<string, unknown> =>
          Boolean(c) && typeof (c as { title?: unknown }).title === 'string',
      )
      .map((c) => ({
        existingId:
          typeof c.existing_id === 'string' && known.has(c.existing_id)
            ? c.existing_id
            : null,
        title: String(c.title),
        description: typeof c.description === 'string' ? c.description : '',
        passages: Array.isArray(c.passages)
          ? c.passages.filter((p): p is number => Number.isInteger(p))
          : [],
      }));
  }
}
