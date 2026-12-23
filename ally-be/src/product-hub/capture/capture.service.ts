import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { LoggerService } from 'src/logger/logger.service';
import {
  CAPTURE_LIMITS,
  CAPTURE_SOURCES,
  IDEA_STATES,
  type CaptureSource,
  type IdeaState,
  type IdeaStatus,
  type UnderstandSkip,
} from './capture.constants';
import {
  checkUnderstanding,
  cleanArea,
  cleanTitle,
  cleanWords,
  deleteBlocker,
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
import {
  OLD_ROADMAP_LINK,
  type OldRoadmapLinkPort,
} from '../opportunities/old-roadmap-link';

export interface IdeaView {
  id: string;
  state: IdeaState;
  /**
   * Before HP10, for an admin build released before this one: always `idea`, and `status` read
   * from `state`. Drop both once the admin reads `state` everywhere.
   */
  kind: 'idea';
  status: IdeaStatus;
  title: string;
  words: string;
  source: CaptureSource;
  type: TypeOption | null;
  area: string | null;
  readyForInterviewAt: Date | null;
  /** Copied from the old Roadmap (chunk 10a): `{ code }`, shown as "From the old Roadmap". */
  fromOldRoadmap: { code: string } | null;
  createdAt: Date;
  updatedAt: Date;
  /** Latest activity, for the Roadmap list's order (chunk 10d). */
  activityAt: Date;
}

export interface SimilarView {
  id: string;
  state: IdeaState;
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

import { canReadIdea } from '../draft-notes/draft-notes.rules';
import {
  OWNER_DECISION_HOOK,
  type OwnerDecisionHook,
} from '../owner-decisions/owner-decisions.hook';

const NOT_FOUND = "We couldn't find that idea.";
/** A first reply that only says to begin adds nothing to the idea's words (chunk 10f). */
const JUST_GO = /^(go|go ahead|start|ok|okay|yes|sure)[.! ]*$/i;

const CLOSED =
  'This idea is closed. It stays here for reference and asks nothing.';

/**
 * Hub Home capture (chunk 04). Saves the words first as a Not started idea, then asks the model
 * once what it understood; the owner leaves it saved or starts the interview now (plan.md HP10:
 * ideas only, no notes). Every read and write is scoped to the caller's own ideas, except the
 * similar-ideas lookup, which reads Hub rows only. Writes go only to `product_hub_ideas` and
 * `_idea_links`.
 */
@Injectable()
export class CaptureService {
  private readonly logger = LoggerService.getInstance(CaptureService.name);

  constructor(
    @Inject(CAPTURE_STORE) private readonly store: CaptureStorePort,
    @Inject(CAPTURE_UNDERSTANDER)
    private readonly understander: CaptureUnderstanderPort,
    @Optional()
    @Inject(OLD_ROADMAP_LINK)
    private readonly oldLink?: OldRoadmapLinkPort,
    /** 12-15 (HP11): closing withdraws a waiting decision; reopen after a rejection resumes. */
    @Optional()
    @Inject(OWNER_DECISION_HOOK)
    private readonly ownerDecisions?: OwnerDecisionHook,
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

  /**
   * My ideas: every state, or one. `kind` is the pre-HP10 query an older admin build sends:
   * `idea` lists every idea, `note` the Not started ones (what notes were).
   */
  async list(
    userId: number,
    query: { state?: unknown; kind?: unknown },
  ): Promise<IdeaView[]> {
    let state: IdeaState | null = null;
    if (query.state !== undefined && query.state !== '') {
      if (!IDEA_STATES.includes(query.state as IdeaState)) {
        throw new BadRequestException(
          'Ask for Not started, In interview, Opportunity or Closed ideas.',
        );
      }
      state = query.state as IdeaState;
    } else if (query.kind === 'note') {
      state = 'not_started';
    }
    const [rows, types] = await Promise.all([
      this.store.listOwn(userId, state),
      this.store.currentTypes(),
    ]);
    return rows.map((row) => this.view(row, types));
  }

  async detail(userId: number, id: string) {
    // Revamp R6: anyone with the Hub may read an idea In interview or an Opportunity (its draft
    // PRD); only its owner may change it, so the rest get no actions and no similar ideas.
    const row = await this.store.find(id);
    if (!row || !canReadIdea(row, userId))
      throw new NotFoundException(NOT_FOUND);
    if (row.ownerUserId !== userId) return this.readOnlyDetail(userId, row);
    const idea = await this.mustOwn(userId, id);
    const [types, links, facts] = await Promise.all([
      this.store.currentTypes(),
      this.store.links(id),
      this.store.deleteFacts(id),
    ]);
    const linked = new Set(links.map((l) => l.linkedId));
    const code =
      idea.state === 'opportunity' && this.store.opportunityCodeOf
        ? await this.store.opportunityCodeOf(id)
        : null;
    return {
      idea: await this.withFullOldTitle(userId, this.view(idea, types), idea),
      /** Its Opportunity, while it is one: the closing card and the header chip link to it. */
      opportunity: code ? { code } : null,
      /** Revamp R6: the reader owns it (others read its draft and comment, nothing more). */
      mine: true,
      /** Chunk 10i: the owner may delete it for good (never an Opportunity, never imported). */
      canDelete: deleteBlocker(idea, facts, userId) === null,
      /** Hub-fixes 12-10: the owner may close it (Not started or In interview, no Opportunity). */
      canClose:
        (idea.state === 'not_started' || idea.state === 'in_interview') &&
        !facts.opportunity,
      /** A closed idea the owner may reopen (never one closed on the old Roadmap). */
      canReopen: idea.state === 'closed' && !idea.oldRoadmapCode,
      links: links.map((l) => ({
        id: l.linkedId,
        state: l.linkedState,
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

  /**
   * Pre-HP10 "Keep as a note", for an older admin build: an idea in interview goes back to Not
   * started (as keeping it as a note did). Not started, Opportunity and Closed ideas are left.
   */
  async keepAsNote(userId: number, id: string): Promise<IdeaView> {
    const row = await this.mustOwn(userId, id);
    if (row.state === 'in_interview') {
      await this.store.update(
        id,
        {
          state: 'not_started',
          readyForInterviewAt: null,
        },
        userId,
      );
    }
    return this.reread(userId, id);
  }

  /**
   * Close an idea (chunk 10c; also the Hub agent's allowlisted "close my idea"): the owner's own
   * idea becomes Closed, kept for reference. Hub-fixes 12-10: an idea in interview closes too,
   * while it has no Opportunity (a fresh capture starts its interview at once, so "Not started
   * only" left nothing closable); its waiting cards and open decisions are withdrawn with it. An
   * Opportunity isn't closed here: it has Not pursuing.
   */
  async close(userId: number, id: string): Promise<IdeaView> {
    const row = await this.mustOwn(userId, id);
    if (row.state === 'closed') return this.reread(userId, id);
    const out = await this.store.closeIdea(id, userId);
    if (!out.closed) {
      if (out.reason === 'not_found') throw new NotFoundException(NOT_FOUND);
      if (out.reason === 'not_owner')
        throw new ForbiddenException(
          'Only the person who wrote this idea can close it.',
        );
      throw new BadRequestException(
        'This idea is an Opportunity now. Mark it Not pursuing on the Opportunity instead.',
      );
    }
    await this.ownerDecisions?.withdraw?.(id).catch(() => undefined);
    this.logger.info(
      `[PRODUCT_HUB_IDEA] closed idea=${id} by=${userId} withdrew cards=${out.withdrawnCards} decisions=${out.withdrawnDecisions}`,
    );
    return this.reread(userId, id);
  }

  /**
   * Chunk 10i: the owner deletes their idea for good, so they can start again: the idea and every
   * Hub row hanging off it (its chat, answers, pieces, evidence, Needs you cards, links, activity)
   * in one transaction. Never an Opportunity, never an old Roadmap import, never someone else's.
   */
  async remove(userId: number, id: string): Promise<void> {
    const out = await this.store.deleteIdea(id, userId);
    if (!out.deleted) {
      switch (out.reason) {
        case 'not_found':
          throw new NotFoundException(NOT_FOUND);
        case 'not_owner':
          throw new ForbiddenException(
            'Only the person who wrote this note can delete it.',
          );
        case 'opportunity':
          throw new ConflictException(
            "This note became an Opportunity, so it can't be deleted.",
          );
        case 'imported':
          throw new ConflictException(
            "This note came from the old Roadmap, so it can't be deleted.",
          );
      }
    }
    this.logger.info(
      `[PRODUCT_HUB_IDEA] deleted: user ${userId} deleted idea ${id} "${out.title}"`,
    );
  }

  /** Undo a close: the owner's Closed idea goes back to Not started. */
  async reopen(userId: number, id: string): Promise<IdeaView> {
    const row = await this.mustOwn(userId, id);
    if (row.state !== 'closed') return this.reread(userId, id);
    if (row.oldRoadmapCode) {
      throw new BadRequestException(
        'This idea was closed on the old Roadmap. It stays closed here.',
      );
    }
    // 12-15 (HP11): sent back by the product owner, it reopens where the interview was.
    await this.store.update(id, { state: 'not_started' }, userId);
    await this.ownerDecisions
      ?.resumeAfterReject?.(userId, id)
      .catch(() => false);
    return this.reread(userId, id);
  }

  /** Pre-HP10 "Make it an idea", for an older admin build: every capture is an idea now. */
  async makeIdea(userId: number, id: string): Promise<IdeaView> {
    await this.mustOwn(userId, id);
    return this.reread(userId, id);
  }

  /**
   * "Start the interview": Not started → In interview. Interviews come with chunk 06 (Strategy
   * port 15–16); until then no agent runs and nobody is told. A closed idea stays closed.
   */
  async startInterview(
    userId: number,
    id: string,
    now: Date = new Date(),
  ): Promise<IdeaView> {
    const row = await this.mustOwn(userId, id);
    if (row.state === 'closed') throw new BadRequestException(CLOSED);
    if (row.state !== 'not_started') return this.reread(userId, id);
    await this.store.update(
      id,
      {
        state: 'in_interview',
        readyForInterviewAt: now,
      },
      userId,
    );
    return this.reread(userId, id);
  }

  /**
   * Chunk 10f: the first reply in a Not started note's chat starts it. Anything the owner adds
   * (not just "go") joins the idea's words, so research and the interview read it. An idea with
   * no type gets the likely one (the capture understander, within its daily cap) and the reply
   * says which. Also used when an interview waits only for a type. Returns the type it picked.
   */
  async startFromChat(
    userId: number,
    id: string,
    words: string,
    now: Date = new Date(),
  ): Promise<{ idea: IdeaView; pickedType: string | null }> {
    const row = await this.mustOwn(userId, id);
    if (row.state === 'closed') throw new BadRequestException(CLOSED);
    const said = (words ?? '').trim();
    const adds = said && !JUST_GO.test(said);
    const combined = adds ? `${row.words}\n\n${said}` : row.words;
    if (adds) await this.store.update(id, { words: combined }, userId);
    let pickedType: string | null = null;
    if (!row.typeId) {
      const used = await this.store.understandCallsSince(
        userId,
        istDayStart(now),
      );
      if (used < CAPTURE_LIMITS.DAILY_UNDERSTAND_CAP) {
        const types = await this.store.currentTypes();
        try {
          const answer = await this.understander.understand({
            words: combined,
            types,
            areas: await this.store.areas(),
            ideaId: id,
          });
          const checked = checkUnderstanding(answer.text, types);
          if (checked.typeId) {
            pickedType =
              types.find((t) => t.id === checked.typeId)?.name ?? null;
            await this.store.update(
              id,
              {
                typeId: checked.typeId,
                area: row.area ? undefined : (checked.area ?? undefined),
                understanding: {
                  called: true,
                  model: answer.model,
                  answer: answer.text,
                },
              },
              userId,
            );
          }
        } catch (error) {
          this.logger.warn(
            `[PRODUCT_HUB_CAPTURE] type pick failed idea=${id}: ${
              (error as Error)?.message ?? error
            }`,
          );
        }
      }
    }
    const idea =
      row.state === 'not_started'
        ? await this.startInterview(userId, id, now)
        : await this.reread(userId, id);
    return { idea, pickedType };
  }

  /** "Link it as evidence": point this idea at an earlier Hub idea. */
  async link(userId: number, id: string, linkedId: string): Promise<void> {
    await this.mustOwn(userId, id);
    if (linkedId === id) {
      throw new BadRequestException("An idea can't be evidence for itself.");
    }
    const linked = await this.store.find(linkedId);
    if (!linked) throw new NotFoundException(NOT_FOUND);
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
      candidates.map((c) => ({ id: c.id, title: c.title, text: c.words })),
    );
    const byId = new Map(candidates.map((c) => [c.id, c]));
    return ranked.flatMap(({ id }) => {
      const row = byId.get(id);
      if (!row) return [];
      return [
        {
          id: row.id,
          state: row.state,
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

  private async readOnlyDetail(userId: number, idea: IdeaRow) {
    const [types, links] = await Promise.all([
      this.store.currentTypes(),
      this.store.links(idea.id),
    ]);
    const code =
      idea.state === 'opportunity' && this.store.opportunityCodeOf
        ? await this.store.opportunityCodeOf(idea.id)
        : null;
    return {
      idea: await this.withFullOldTitle(userId, this.view(idea, types), idea),
      opportunity: code ? { code } : null,
      mine: false,
      canDelete: false,
      canClose: false,
      canReopen: false,
      links: links.map((l) => ({
        id: l.linkedId,
        state: l.linkedState,
        title: l.title,
        ownerName: l.ownerName,
        linkedAt: l.createdAt,
      })),
      similar: [],
    };
  }

  /** The caller's own capture, or 404: someone else's is never shown or changed. */
  private async mustOwn(userId: number, id: string): Promise<IdeaRow> {
    const row = await this.store.find(id);
    if (!row || row.ownerUserId !== userId) {
      throw new NotFoundException(NOT_FOUND);
    }
    return row;
  }

  /**
   * Chunk 10d: the import kept at most 120 characters of an old Roadmap title, ending in "…". The
   * old row is the source of truth, so an imported idea shortened that way shows the old item's
   * full title. Only a shortened title is replaced: an app user's report keeps its pointer title.
   */
  private async withFullOldTitle(
    userId: number,
    view: IdeaView,
    row: IdeaRow,
  ): Promise<IdeaView> {
    const code = row.oldRoadmapCode;
    if (!code || !this.oldLink || !view.title.endsWith('…')) return view;
    try {
      const old = (await this.oldLink.views(userId, [code])).get(
        code.toUpperCase(),
      );
      const kept = view.title.slice(0, -1).trimEnd();
      return old?.title && old.title.startsWith(kept)
        ? { ...view, title: old.title }
        : view;
    } catch (err) {
      this.logger.info(
        `[PRODUCT_HUB_IDEA] old title unavailable for ${code}: ${(err as Error).message}`,
      );
      return view;
    }
  }

  private view(row: IdeaRow, types: TypeOption[]): IdeaView {
    const type = row.typeId
      ? (types.find((t) => t.id === row.typeId) ?? null)
      : null;
    return {
      id: row.id,
      state: row.state,
      kind: 'idea',
      status:
        row.state === 'in_interview' || row.state === 'opportunity'
          ? 'ready_for_interview'
          : 'new',
      title: row.title,
      words: row.words,
      source: row.source,
      type,
      area: row.area,
      readyForInterviewAt: row.readyForInterviewAt,
      fromOldRoadmap: row.oldRoadmapCode ? { code: row.oldRoadmapCode } : null,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
      activityAt: row.activityAt ?? row.updatedAt,
    };
  }
}
