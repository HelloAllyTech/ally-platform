import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { LoggerService } from 'src/logger/logger.service';
import { FrontDoorService } from '../front-door/front-door.service';
import {
  DRAFT_NOTES_STORE,
  type DraftNoteRow,
  type DraftNotesStorePort,
} from './draft-notes.store';
import {
  canReadIdea,
  DRAFT_NOTE_LIMITS,
  hubQuestion,
} from './draft-notes.rules';

const NOT_FOUND = "We couldn't find that idea.";

/** The Hub agent's answer mode, as the front door runs it. */
export interface HubAsker {
  askAbout(
    userId: number,
    words: string,
  ): Promise<{
    runId: string;
    status: string;
    text: string;
    citations: unknown[];
  }>;
}

/**
 * Notes in a draft PRD's margin (revamp R6): select text, then ask the Hub about it or comment for
 * people. Asking saves the question at once and answers it in the background with the Hub agent
 * (answer mode, read tools only, the front door's caps), so the margin shows "working" and polls.
 */
@Injectable()
export class DraftNotesService {
  private readonly logger = LoggerService.getInstance(DraftNotesService.name);

  constructor(
    @Inject(DRAFT_NOTES_STORE) private readonly store: DraftNotesStorePort,
    @Inject(FrontDoorService) private readonly hub: HubAsker,
  ) {}

  async list(userId: number, ideaId: string) {
    const idea = await this.readable(userId, ideaId);
    await this.store.reapWorking(
      ideaId,
      new Date(Date.now() - DRAFT_NOTE_LIMITS.STALE_WORKING_MS),
    );
    const rows = await this.store.notes(ideaId);
    const replies = new Map<string, DraftNoteRow[]>();
    for (const r of rows)
      if (r.parentId)
        replies.set(r.parentId, [...(replies.get(r.parentId) ?? []), r]);
    return {
      /** Whose draft it is, for a reader who isn't its owner. */
      owner: { userId: Number(idea.ownerUserId), name: idea.ownerName ?? null },
      notes: rows
        .filter((r) => !r.parentId)
        .map((r) => ({
          id: r.id,
          kind: r.kind,
          pieceId: r.pieceId,
          quote: r.quote,
          body: r.body,
          by: { userId: r.userId, name: r.userName },
          at: r.createdAt,
          mine: r.userId === userId,
          hub:
            r.kind === 'hub'
              ? {
                  status: r.hubStatus,
                  answer: r.hubAnswer,
                  citations: r.hubCitations ?? [],
                }
              : null,
          resolvedAt: r.resolvedAt,
          canResolve:
            !r.resolvedAt &&
            (r.userId === userId || Number(idea.ownerUserId) === userId),
          replies: (replies.get(r.id) ?? []).map((x) => ({
            id: x.id,
            body: x.body,
            by: { userId: x.userId, name: x.userName },
            at: x.createdAt,
            mine: x.userId === userId,
          })),
        })),
    };
  }

  async add(
    userId: number,
    ideaId: string,
    input: { kind: unknown; body: unknown; quote?: unknown; pieceId?: unknown },
  ) {
    const idea = await this.readable(userId, ideaId);
    const kind =
      input.kind === 'hub'
        ? 'hub'
        : input.kind === 'comment'
          ? 'comment'
          : null;
    if (!kind) throw new BadRequestException('Ask the Hub or comment.');
    const body = this.text(input.body);
    const quote =
      typeof input.quote === 'string' && input.quote.trim()
        ? input.quote
            .trim()
            .replace(/\s+/g, ' ')
            .slice(0, DRAFT_NOTE_LIMITS.QUOTE_MAX)
        : null;
    const pieceId =
      typeof input.pieceId === 'string' &&
      /^[0-9a-f-]{36}$/i.test(input.pieceId)
        ? input.pieceId
        : null;
    const id = await this.store.insert({
      ideaId,
      parentId: null,
      pieceId,
      quote,
      kind,
      userId,
      body,
      hubStatus: kind === 'hub' ? 'working' : null,
    });
    if (kind === 'hub') {
      const section = pieceId
        ? await this.store.pieceName(ideaId, pieceId)
        : null;
      void this.answer(
        id,
        userId,
        hubQuestion({ title: idea.title, ideaId, section, quote, body }),
      );
    }
    return { id };
  }

  async reply(userId: number, ideaId: string, noteId: string, body: unknown) {
    await this.readable(userId, ideaId);
    const note = await this.store.note(noteId);
    if (!note || note.ideaId !== ideaId || note.parentId)
      throw new NotFoundException("We couldn't find that note.");
    const id = await this.store.insert({
      ideaId,
      parentId: note.id,
      pieceId: note.pieceId,
      quote: null,
      kind: 'comment',
      userId,
      body: this.text(body),
      hubStatus: null,
    });
    return { id };
  }

  async resolve(userId: number, ideaId: string, noteId: string) {
    const idea = await this.readable(userId, ideaId);
    const note = await this.store.note(noteId);
    if (!note || note.ideaId !== ideaId || note.parentId)
      throw new NotFoundException("We couldn't find that note.");
    if (note.userId !== userId && Number(idea.ownerUserId) !== userId)
      throw new ForbiddenException(
        'Only its author or the idea’s owner can resolve it.',
      );
    await this.store.resolve(noteId, userId);
    return { resolved: true };
  }

  private async answer(id: string, userId: number, words: string) {
    try {
      const out = await this.hub.askAbout(userId, words);
      const ok = out.status === 'finished' && !!out.text;
      await this.store.answer(id, {
        status: ok ? 'answered' : 'failed',
        text: out.text || null,
        citations: out.citations ?? [],
        runId: out.runId ?? null,
      });
    } catch (e) {
      this.logger.warn(
        `[PRODUCT_HUB_DRAFT_NOTES] ${id}: ${(e as Error).message}`,
      );
      await this.store
        .answer(id, {
          status: 'failed',
          text: null,
          citations: [],
          runId: null,
        })
        .catch(() => undefined);
    }
  }

  private text(body: unknown): string {
    const text = typeof body === 'string' ? body.trim() : '';
    if (!text) throw new BadRequestException('Write something first.');
    if (text.length > DRAFT_NOTE_LIMITS.BODY_MAX)
      throw new BadRequestException(
        `Keep it to ${DRAFT_NOTE_LIMITS.BODY_MAX} characters.`,
      );
    return text;
  }

  private async readable(userId: number, ideaId: string) {
    const idea = await this.store.idea(ideaId);
    if (!idea || !canReadIdea(idea, userId))
      throw new NotFoundException(NOT_FOUND);
    return idea;
  }
}
