import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { LlmTask } from 'src/learn/enum/llm-task.enum';
import {
  HANDBOOK_GRADE_MAX_OUTPUT_TOKENS,
  HANDBOOK_GRADE_TASK_ID,
  HANDBOOK_WRITE_MAX_OUTPUT_TOKENS,
  HANDBOOK_WRITE_TASK_ID,
  HANDBOOK_WRITER_MAX_NOTES,
  HandbookVoice,
} from '../constants/handbook-generation.constants';
import {
  buildGradeUserPrompt,
  buildWriterSystem,
  buildWriterUserPrompt,
  HANDBOOK_GRADE_SYSTEM,
} from '../constants/handbook-generation.prompt';
import { HandbookChapterVersion } from '../entity/handbook-chapter-version.entity';
import { HandbookChangeGrade, HandbookErrorCode } from '../enum/handbook.enum';
import {
  bodyWordCount,
  chapterReferencesSource,
  ChapterProblem,
  checkChapter,
  gateCodes,
  normaliseChapter,
  readingMinutes,
  WrittenChapter,
} from '../util/chapter.util';
import { HandbookProcessingError } from '../util/handbook-error.util';
import { inputHash } from '../util/outline.util';
import { wordsOf } from '../util/no-copy.util';
import { HandbookModelService } from './handbook-model.service';
import { centralNotes, GenerationContext } from './handbook-outline.service';
import { EngineNote, TreeNode } from './handbook-tree.service';

export interface WriteJob {
  bookSlug: string;
  bookTitle: string;
  voice: HandbookVoice;
  node: TreeNode;
  tree: TreeNode[];
  noteById: Map<string, EngineNote>;
  /** Chapter id → `section/sub/chapter`. */
  paths: Map<string, string>;
  relatedIds: string[];
  previous: HandbookChapterVersion | null;
}

const headingsOf = (md: string) =>
  [...md.matchAll(/^##\s+(.+)$/gm)].map((m) => m[1].trim()).slice(0, 12);

/**
 * Writes one chapter from its key points (plans/book-ai §8) and stores it as a new chapter
 * version at once, so a stop or crash never loses it. Code checks the draft; a draft with problems
 * gets ONE more attempt with the problems spelled out, and the better of the two is kept. Any
 * remaining gate problem is left for the checking phase to hold the version on.
 */
@Injectable()
export class HandbookWriterService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly model: HandbookModelService,
  ) {}

  async write(
    ctx: GenerationContext,
    job: WriteJob,
  ): Promise<HandbookChapterVersion> {
    const { node, tree, paths } = job;
    const byId = new Map(tree.map((n) => [n.id, n]));
    const notes = centralNotes(
      node.noteIds,
      job.noteById,
      HANDBOOK_WRITER_MAX_NOTES,
    );
    const stances = notes.filter((n) => n.kind === 'stance').length;
    const href = (id: string) => `/book/${job.bookSlug}/${paths.get(id)}`;
    const siblings = tree
      .filter((n) => n.parentId === node.parentId && n.id !== node.id)
      .sort((a, b) => a.position - b.position);
    const linkIds = [
      ...new Set([
        ...node.prerequisiteIds,
        ...job.relatedIds,
        ...siblings.map((s) => s.id),
      ]),
    ].filter((id) => byId.get(id)?.type === 'chapter' && paths.has(id));
    const linkablePaths = new Set(
      tree
        .filter((n) => n.type === 'chapter')
        .map((n) => paths.get(n.id)!)
        .filter(Boolean),
    );
    const breadcrumb: string[] = [];
    for (
      let p = byId.get(node.parentId ?? '');
      p;
      p = byId.get(p.parentId ?? '')
    ) {
      breadcrumb.unshift(p.title);
    }

    const base = {
      bookTitle: job.bookTitle,
      breadcrumb,
      title: node.title,
      level: node.level,
      brief: node.brief,
      prerequisites: node.prerequisiteIds
        .map((id) => byId.get(id)?.title)
        .filter(Boolean) as string[],
      siblings: siblings.map((s) => s.title),
      links: linkIds.map((id) => ({
        title: byId.get(id)!.title,
        href: href(id),
      })),
      points: notes.map((n) => ({
        kind: n.kind,
        level: n.level,
        text: n.text,
      })),
    };
    const checkCtx = {
      bookSlug: job.bookSlug,
      linkablePaths,
      noteTexts: node.noteIds
        .map((id) => job.noteById.get(id)?.text)
        .filter(Boolean) as string[],
    };

    const attempt = async (problems?: ChapterProblem[]) => {
      const res = await this.model.json(
        {
          taskId: HANDBOOK_WRITE_TASK_ID,
          task: LlmTask.HANDBOOK_CHAPTER_WRITE,
          system: buildWriterSystem(job.voice),
          prompt: buildWriterUserPrompt({
            ...base,
            problems: problems?.map((p) => p.hint),
          }),
          maxTokens: HANDBOOK_WRITE_MAX_OUTPUT_TOKENS,
          handbookId: ctx.handbookId,
          runId: ctx.runId,
        },
        (raw) => {
          const { chapter } = normaliseChapter(raw, stances);
          return chapter.bodyMd ? chapter : null;
        },
        problems ? 1 : 2,
      );
      await ctx.spend(res.costUsd);
      return res;
    };

    const first = await attempt();
    if (!first.value) {
      throw new HandbookProcessingError(
        first.errorCode ?? HandbookErrorCode.MODEL_OUTPUT_UNUSABLE,
      );
    }
    let chapter: WrittenChapter = first.value;
    let problems = checkChapter(chapter, checkCtx);
    if (problems.length) {
      const second = await attempt(problems);
      if (second.value) {
        const again = checkChapter(second.value, checkCtx);
        const score = (p: ChapterProblem[]) =>
          gateCodes(p).length * 100 + p.length;
        if (score(again) <= score(problems)) {
          chapter = second.value;
          problems = again;
        }
      }
    }

    let grade: HandbookChangeGrade = HandbookChangeGrade.NEW;
    let whatChanged: string | null = null;
    if (job.previous) {
      ({ grade, whatChanged } = await this.grade(ctx, job.previous, chapter));
    }

    const words = bodyWordCount(chapter.bodyMd);
    const hash = inputHash(node.noteIds, node.brief, job.voice);
    return this.store(node, chapter, {
      hash,
      grade,
      whatChanged,
      words,
      runId: ctx.runId,
      relatedIds: job.relatedIds,
      noteIds: node.noteIds,
    });
  }

  /** How big a rewrite was (cheap model). Unusable reply → "meaningful": better a mark than none. */
  private async grade(
    ctx: GenerationContext,
    previous: HandbookChapterVersion,
    next: WrittenChapter,
  ): Promise<{ grade: HandbookChangeGrade; whatChanged: string | null }> {
    const res = await this.model.json(
      {
        taskId: HANDBOOK_GRADE_TASK_ID,
        task: LlmTask.HANDBOOK_CHANGE_GRADE,
        system: HANDBOOK_GRADE_SYSTEM,
        prompt: buildGradeUserPrompt(
          {
            inShort: previous.inShort,
            takeaways: previous.takeaways,
            headings: headingsOf(previous.bodyMd),
            words: previous.wordCount,
          },
          {
            inShort: next.inShort,
            takeaways: next.takeaways,
            headings: headingsOf(next.bodyMd),
            words: bodyWordCount(next.bodyMd),
          },
        ),
        maxTokens: HANDBOOK_GRADE_MAX_OUTPUT_TOKENS,
        handbookId: ctx.handbookId,
        runId: ctx.runId,
      },
      (raw) => {
        const g = raw.grade;
        if (g !== 'small' && g !== 'meaningful' && g !== 'major') return null;
        return {
          grade: g as HandbookChangeGrade,
          whatChanged: cleanWhatChanged(raw.whatChanged),
        };
      },
    );
    await ctx.spend(res.costUsd);
    return (
      res.value ?? { grade: HandbookChangeGrade.MEANINGFUL, whatChanged: null }
    );
  }

  /** Insert the next revision. Revisions only go up (UNIQUE (node_id, revision) backs it). */
  async store(
    node: { id: string; title: string },
    ch: WrittenChapter,
    meta: {
      hash: string;
      grade: HandbookChangeGrade;
      whatChanged: string | null;
      words: number;
      runId: string | null;
      relatedIds: string[];
      noteIds: string[];
    },
  ): Promise<HandbookChapterVersion> {
    return this.dataSource.transaction(async (m) => {
      const [{ next }] = await m.query(
        `SELECT coalesce(max("revision"), 0) + 1 AS next FROM "handbook_chapter_versions" WHERE "node_id" = $1`,
        [node.id],
      );
      return m.save(
        m.create(HandbookChapterVersion, {
          nodeId: node.id,
          revision: Number(next),
          title: node.title,
          bodyMd: ch.bodyMd,
          inShort: ch.inShort,
          takeaways: ch.takeaways,
          glossary: ch.glossary,
          relatedNodeIds: meta.relatedIds,
          noteIds: meta.noteIds,
          inputHash: meta.hash,
          changeGrade: meta.grade,
          whatChanged: meta.whatChanged,
          wordCount: meta.words,
          readingMinutes: readingMinutes(meta.words),
          createdInRun: meta.runId,
        }),
      );
    });
  }
}

/** One reader-facing line or nothing: ≤ 25 words, never about sources. */
export function cleanWhatChanged(v: unknown): string | null {
  if (typeof v !== 'string') return null;
  const t = v.replace(/\s+/g, ' ').trim();
  if (!t || wordsOf(t).length > 25 || chapterReferencesSource(t)) return null;
  return t;
}
