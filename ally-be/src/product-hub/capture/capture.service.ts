import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { LoggerService } from 'src/logger/logger.service';
import {
  CAPTURE_LIMITS,
  CAPTURE_SOURCES,
  type CaptureKind,
  type CaptureSource,
  type IdeaStatus,
  type UnderstandSkip,
} from './capture.constants';
import {
  checkUnderstanding,
  cleanArea,
  cleanTitle,
  cleanWords,
  fallbackTitle,
  istDayStart,
  rankSimilar,
  type TypeOption,
} from './capture.rules';
import {
  CAPTURE_STORE,
  type CaptureStorePort,
  type IdeaRow,
} from './capture.store';
import {
  CAPTURE_UNDERSTANDER,
  type CaptureUnderstanderPort,
} from './capture.understander';

export interface IdeaView {
  id: string;
  kind: CaptureKind;
  status: IdeaStatus | null;
  title: string;
  words: string;
  source: CaptureSource;
  type: TypeOption | null;
  area: string | null;
  readyForInterviewAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface SimilarView {
  id: string;
  kind: CaptureKind;
  title: string;
  ownerName: string | null;
  mine: boolean;
  createdAt: Date;
  linked: boolean;
}

export interface UnderstoodView {
  /** Whether a model call was made for this capture. */
  called: boolean;
  /** Why nothing was understood, when it wasn't. */
  skipped: UnderstandSkip | null;
  /** What the call filled in (the rest came from code or is still empty). */
  title: boolean;
  type: boolean;
  area: boolean;
}

export interface CaptureResult {
  idea: IdeaView;
  understood: UnderstoodView;
  similar: SimilarView[];
}

const NOT_FOUND = "We couldn't find that idea.";

/**
 * Hub Home capture (chunk 04). Saves the words first (as an idea, as the canvas says), then asks
 * the model once what it understood, and lets the owner keep it as a note or mark it ready for
 * interview. Every read and write is scoped to the caller's own captures, except the similar-notes
 * lookup, which reads Hub rows only. Writes go only to `product_hub_ideas` and `_idea_links`.
 */
@Injectable()
export class CaptureService {
  private readonly logger = LoggerService.getInstance(CaptureService.name);

  constructor(
    @Inject(CAPTURE_STORE) private readonly store: CaptureStorePort,
    @Inject(CAPTURE_UNDERSTANDER)
    private readonly understander: CaptureUnderstanderPort,
  ) {}

  async options(): Promise<{ types: TypeOption[]; areas: string[] }> {
    const [types, areas] = await Promise.all([
      this.store.currentTypes(),
      this.store.areas(),
    ]);
    return { types, areas };
  }

  async capture(
    userId: number,
    input: { words: unknown; source?: unknown },
    now: Date = new Date(),
  ): Promise<CaptureResult> {
    const words = cleanWords(input.words);
    if (!words) {
      throw new BadRequestException('Write or say something first.');
    }
    const source: CaptureSource = CAPTURE_SOURCES.includes(
      input.source as CaptureSource,
    )
      ? (input.source as CaptureSource)
      : 'typed';

    // Saved before any model call: a failed or slow call never loses what was said.
    const saved = await this.store.insert({
      words,
      source,
      title: fallbackTitle(words),
      ownerUserId: userId,
    });

    const types = await this.store.currentTypes();
    const understood: UnderstoodView = {
      called: false,
      skipped: null,
      title: false,
      type: false,
      area: false,
    };
    const usedToday = await this.store.understandCallsSince(
      userId,
      istDayStart(now),
    );
    if (usedToday >= CAPTURE_LIMITS.DAILY_UNDERSTAND_CAP) {
      understood.skipped = 'daily_cap';
      await this.store.update(saved.id, {
        understanding: { called: false, skipped: 'daily_cap' },
      });
    } else {
      understood.called = true;
      try {
        const areas = await this.store.areas();
        const answer = await this.understander.understand({
          words,
          types,
          areas,
          ideaId: saved.id,
        });
        const checked = checkUnderstanding(answer.text, types);
        understood.title = !!checked.title;
        understood.type = !!checked.typeId;
        understood.area = !!checked.area;
        await this.store.update(saved.id, {
          title: checked.title ?? undefined,
          typeId: checked.typeId ?? undefined,
          area: checked.area ?? undefined,
          understanding: {
            called: true,
            model: answer.model,
            answer: answer.text,
          },
        });
      } catch (error) {
        understood.skipped = 'failed';
        this.logger.warn(
          `[PRODUCT_HUB_CAPTURE] understanding failed idea=${saved.id}: ${
            (error as Error)?.message ?? error
          }`,
        );
        await this.store.update(saved.id, {
          understanding: { called: true, skipped: 'failed' },
        });
      }
    }

    const idea = await this.mustOwn(userId, saved.id);
    return {
      idea: this.view(idea, types),
      understood,
      similar: await this.similar(userId, idea, new Set()),
    };
  }

  async list(userId: number, kind: unknown): Promise<IdeaView[]> {
    if (kind !== 'idea' && kind !== 'note') {
      throw new BadRequestException('Ask for ideas or notes.');
    }
    const [rows, types] = await Promise.all([
      this.store.listOwn(userId, kind),
      this.store.currentTypes(),
    ]);
    return rows.map((row) => this.view(row, types));
  }

  async detail(userId: number, id: string) {
    const idea = await this.mustOwn(userId, id);
    const [types, links] = await Promise.all([
      this.store.currentTypes(),
      this.store.links(id),
    ]);
    const linked = new Set(links.map((l) => l.linkedId));
    return {
      idea: this.view(idea, types),
      links: links.map((l) => ({
        id: l.linkedId,
        kind: l.linkedKind,
        title: l.title,
        ownerName: l.ownerName,
        linkedAt: l.createdAt,
      })),
      similar: await this.similar(userId, idea, linked),
    };
  }

  async edit(
    userId: number,
    id: string,
    input: { title?: unknown; typeId?: unknown; area?: unknown },
  ): Promise<IdeaView> {
    await this.mustOwn(userId, id);
    const types = await this.store.currentTypes();
    const patch: {
      title?: string;
      typeId?: string | null;
      area?: string | null;
    } = {};
    if (input.title !== undefined) {
      const title = cleanTitle(input.title);
      if (!title) throw new BadRequestException('Give it a title.');
      patch.title = title;
    }
    if (input.typeId !== undefined) {
      if (input.typeId === null) patch.typeId = null;
      else {
        const type = types.find((t) => t.id === input.typeId);
        if (!type) {
          throw new BadRequestException(
            "That type isn't in Settings any more. Pick another.",
          );
        }
        patch.typeId = type.id;
      }
    }
    if (input.area !== undefined) {
      patch.area = input.area === null ? null : cleanArea(input.area);
    }
    await this.store.update(id, patch);
    return this.view(await this.mustOwn(userId, id), types);
  }

  /** "Keep as a note": an idea becomes a note, kept as insight. */
  async keepAsNote(userId: number, id: string): Promise<IdeaView> {
    await this.mustOwn(userId, id);
    await this.store.update(id, {
      kind: 'note',
      status: null,
      readyForInterviewAt: null,
    });
    return this.reread(userId, id);
  }

  /** A note back to an idea, not yet ready for interview. */
  async makeIdea(userId: number, id: string): Promise<IdeaView> {
    const row = await this.mustOwn(userId, id);
    if (row.kind === 'idea') return this.reread(userId, id);
    await this.store.update(id, { kind: 'idea', status: 'new' });
    return this.reread(userId, id);
  }

  /**
   * "Start the interview". Interviews come with chunks 05–06 (Strategy port 15–16); until then
   * the idea is only marked ready. No agent runs and nobody is told.
   */
  async startInterview(
    userId: number,
    id: string,
    now: Date = new Date(),
  ): Promise<IdeaView> {
    const row = await this.mustOwn(userId, id);
    if (row.kind === 'idea' && row.status === 'ready_for_interview') {
      return this.reread(userId, id);
    }
    await this.store.update(id, {
      kind: 'idea',
      status: 'ready_for_interview',
      readyForInterviewAt: now,
    });
    return this.reread(userId, id);
  }

  /** "Link it as evidence": point this capture at an earlier Hub note or idea. */
  async link(userId: number, id: string, linkedId: string): Promise<void> {
    await this.mustOwn(userId, id);
    if (linkedId === id) {
      throw new BadRequestException("An idea can't be evidence for itself.");
    }
    const linked = await this.store.find(linkedId);
    if (!linked) throw new NotFoundException("We couldn't find that note.");
    await this.store.addLink({
      ideaId: id,
      linkedId,
      kind: 'evidence',
      createdBy: userId,
    });
  }

  async unlink(userId: number, id: string, linkedId: string): Promise<void> {
    await this.mustOwn(userId, id);
    await this.store.removeLink(id, linkedId);
  }

  private async similar(
    userId: number,
    idea: IdeaRow,
    linked: Set<string>,
  ): Promise<SimilarView[]> {
    const candidates = await this.store.similarCandidates(idea.id);
    const ranked = rankSimilar(
      `${idea.title} ${idea.words}`,
      candidates.map((c) => ({ id: c.id, text: `${c.title} ${c.words}` })),
    );
    const byId = new Map(candidates.map((c) => [c.id, c]));
    return ranked.flatMap(({ id }) => {
      const row = byId.get(id);
      if (!row) return [];
      return [
        {
          id: row.id,
          kind: row.kind,
          title: row.title,
          ownerName: row.ownerName,
          mine: row.ownerUserId === userId,
          createdAt: row.createdAt,
          linked: linked.has(row.id),
        },
      ];
    });
  }

  private async reread(userId: number, id: string): Promise<IdeaView> {
    const [row, types] = await Promise.all([
      this.mustOwn(userId, id),
      this.store.currentTypes(),
    ]);
    return this.view(row, types);
  }

  /** The caller's own capture, or 404: someone else's is never shown or changed. */
  private async mustOwn(userId: number, id: string): Promise<IdeaRow> {
    const row = await this.store.find(id);
    if (!row || row.ownerUserId !== userId) {
      throw new NotFoundException(NOT_FOUND);
    }
    return row;
  }

  private view(row: IdeaRow, types: TypeOption[]): IdeaView {
    const type = row.typeId
      ? (types.find((t) => t.id === row.typeId) ?? null)
      : null;
    return {
      id: row.id,
      kind: row.kind,
      status: row.status,
      title: row.title,
      words: row.words,
      source: row.source,
      type,
      area: row.area,
      readyForInterviewAt: row.readyForInterviewAt,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }
}
