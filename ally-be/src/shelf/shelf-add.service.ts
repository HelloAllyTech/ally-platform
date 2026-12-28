import { listPurpose } from '../chatbot/lists/list-purpose';
import { BadRequestException, Injectable, Optional } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { ChatbotMemberRole } from '../chatbot/enum/chatbot.enum';
import { BotDraftActor } from '../bot-draft/enum/bot-draft.enum';
import { ListDefinitionsService } from '../chatbot/lists/list-definitions.service';
import { SentencesService } from '../chatbot/sentences/sentences.service';
import { ChatbotExactAnswersService } from '../chatbot/exact-answers/chatbot-exact-answers.service';
import { normalise } from '../chatbot/exact-answers/exact-answer';
import { WorkingCopyService } from '../bot-draft/working-copy/working-copy.service';
import {
  fieldVersion,
  workingValue,
} from '../bot-draft/working-copy/staged-fields';
import type { ShelfPart } from './part-format';
import {
  applyChoices,
  clashesOf,
  ClashUnresolved,
  type BotHas,
  type Clash,
  type ClashChoice,
  type PendingPart,
} from './pending-parts';
import { validatePart, type PartProblem } from './validate-part';
import { ANSWER_TO_FILL } from './official-parts';
import { ShelfService } from './shelf.service';
import { ShelfInstallService } from './shelf-install.service';
import { ShelfPartUseEntity } from './entity/shelf-part.entity';

/**
 * MESH5 §2a "Adding a part": the change card's server side. Shows what the part adds and every
 * clash (never merged silently), then, with the builder's choices, either waits in the working copy
 * until Publish (a live bot, decision 1) or is written at once (a draft bot). Exact answers always
 * go through the working copy's own `exactAnswers`, with the crisis check that field has.
 */

export type AddResult =
  | { status: 'clashes'; clashes: Clash[] }
  | { status: 'problems'; problems: PartProblem[] }
  | { status: 'waiting' | 'added'; title: string; useId: string | null };

@Injectable()
export class ShelfAddService {
  constructor(
    private readonly shelf: ShelfService,
    private readonly installer: ShelfInstallService,
    private readonly workingCopy: WorkingCopyService,
    private readonly lists: ListDefinitionsService,
    private readonly sentences: SentencesService,
    @Optional() private readonly exactAnswers?: ChatbotExactAnswersService,
  ) {}

  /** What already exists on the bot, live and waiting, for clashes. */
  async botHas(
    chatbotId: string,
    waiting: PendingPart[] = [],
  ): Promise<BotHas> {
    const [lists, rules, live] = await Promise.all([
      this.lists.listLists(chatbotId),
      this.sentences.list(chatbotId),
      this.exactAnswers?.live(chatbotId) ?? Promise.resolve([]),
    ]);
    const waitingLists = waiting.flatMap((p) =>
      p.part.body.kind === 'list' ? p.part.body.lists.map((l) => l.key) : [],
    );
    const waitingRules = waiting.flatMap((p) =>
      p.part.body.kind === 'rule'
        ? p.part.body.rules.map((r) => r.key)
        : p.part.body.kind === 'list'
          ? (p.part.body.rules ?? []).map((r) => r.rule.key)
          : [],
    );
    return {
      lists: new Set([
        ...lists.filter((l) => !l.deleted_at).map((l) => l.key),
        ...waitingLists,
      ]),
      rules: new Set([...rules.map((r) => r.key), ...waitingRules]),
      session: false,
      questions: new Set(live.map((a) => normalise(a.question))),
    };
  }

  /** The card before anything changes: the part, its clashes and the bot's columns check. */
  async preview(chatbotId: string, partId: string) {
    const ctx = await this.workingCopy.forChatbot(
      chatbotId,
      ChatbotMemberRole.EDITOR,
    );
    const { row, part } = await this.shelf.partFor(partId, ctx.chatbot);
    const waiting = workingValue(
      ctx.draft.draftConfig,
      'pendingParts',
    ) as PendingPart[];
    const has = await this.botHas(chatbotId, waiting);
    has.session =
      Boolean((ctx.chatbot.settings as { session?: unknown })?.session) ||
      waiting.some((p) => p.part.body.kind === 'steps');
    return {
      part: {
        id: row.id,
        title: row.title,
        kind: row.kind,
        version: row.currentVersion,
      },
      body: part,
      clashes: clashesOf(part, has),
      // FX20 D1: what the bot will be able to do with each list, as it installs (the card says so).
      abilities:
        part.body.kind === 'list'
          ? part.body.lists.map((list) => ({
              list: list.key,
              name: list.name,
              purpose: listPurpose(list),
            }))
          : [],
      waitsForPublish: ctx.live,
      needsAnswers:
        part.body.kind === 'exact_answers' &&
        part.body.answers.some((a) => a.answers.en === ANSWER_TO_FILL),
    };
  }

  /**
   * Adds a shelf part with the builder's choices. `answers` fills an official exact answer's
   * answer (the template leaves it to the owner).
   */
  async add(
    chatbotId: string,
    partId: string,
    userId: number,
    choices: ClashChoice[] = [],
    answers: Record<string, string> = {},
  ): Promise<AddResult> {
    const ctx = await this.workingCopy.forChatbot(
      chatbotId,
      ChatbotMemberRole.EDITOR,
    );
    const { row, part } = await this.shelf.partFor(partId, ctx.chatbot);
    const result = await this.addPart(ctx, part, choices, answers, {
      partId: row.id,
      version: row.currentVersion,
      userId,
    });
    return result;
  }

  /** Adds any part (a shelf part, or the designer's after its tests) to a bot. */
  async addPart(
    ctx: Awaited<ReturnType<WorkingCopyService['forChatbot']>>,
    part: ShelfPart,
    choices: ClashChoice[],
    answers: Record<string, string>,
    from: { partId: string | null; version: number | null; userId: number },
  ): Promise<AddResult> {
    const chatbotId = ctx.chatbot.id;
    const waiting = workingValue(
      ctx.draft.draftConfig,
      'pendingParts',
    ) as PendingPart[];
    const has = await this.botHas(chatbotId, waiting);
    has.session =
      Boolean((ctx.chatbot.settings as { session?: unknown })?.session) ||
      waiting.some((p) => p.part.body.kind === 'steps');

    let chosen: ShelfPart;
    try {
      chosen = applyChoices(part, has, choices);
    } catch (e) {
      if (e instanceof ClashUnresolved)
        return { status: 'clashes', clashes: e.clashes };
      throw e;
    }
    if (chosen.body.kind === 'exact_answers') {
      chosen.body.answers = chosen.body.answers.map((a) => ({
        ...a,
        id: `ea_${randomUUID().slice(0, 8)}`,
        answers:
          a.answers.en === ANSWER_TO_FILL
            ? { en: (answers[a.question] ?? '').trim() }
            : a.answers,
      }));
    }
    const columns = new Map(
      (await this.lists.listLists(chatbotId))
        .filter((l) => !l.deleted_at)
        .map((l) => [l.key, new Set(l.fields.map((f) => f.key))]),
    );
    const problems = validatePart(chosen, { by: 'builder', columns });
    if (chosen.body.kind === 'exact_answers') {
      if (
        chosen.body.answers.some(
          (a) => !a.answers.en || a.answers.en === ANSWER_TO_FILL,
        )
      ) {
        problems.push({ path: 'answers', message: 'Write each answer first.' });
      }
    }
    if (chosen.body.kind === 'helper') {
      problems.push({
        path: 'helper',
        message: 'Helpers are added from their own card.',
      });
    }
    if (problems.length) return { status: 'problems', problems };
    if (chosen.body.kind === 'exact_answers') {
      // The field's own checks: a crisis question can never be an exact answer.
      const crisis = await this.exactAnswers?.crisisQuestion(
        { id: chatbotId, safetyPack: ctx.chatbot.safetyPack },
        chosen.body.answers.flatMap((a) => [a.question, ...a.wordings]),
      );
      if (crisis) {
        return {
          status: 'problems',
          problems: [{ path: 'answers', message: crisis }],
        };
      }
    }

    const use = from.partId
      ? await this.shelf.uses.save({
          chatbotId,
          partId: from.partId,
          version: from.version ?? 1,
          status: ctx.live ? 'waiting' : 'live',
          addedBy: from.userId,
          liveAt: ctx.live ? null : new Date(),
        } as Partial<ShelfPartUseEntity>)
      : null;

    if (chosen.body.kind === 'exact_answers') {
      const current = workingValue(
        ctx.draft.draftConfig,
        'exactAnswers',
      ) as unknown[];
      await this.workingCopy.editField(
        ctx,
        'exactAnswers',
        [...current, ...chosen.body.answers],
        // The raw stored value's version, as `addExactAnswer` passes it.
        fieldVersion(ctx.draft.draftConfig.exactAnswers),
      );
      if (use && ctx.live === false) await this.installer.markLive(use.id);
      return {
        status: ctx.live ? 'waiting' : 'added',
        title: chosen.title,
        useId: use?.id ?? null,
      };
    }

    if (!ctx.live) {
      await this.installer.install(ctx.chatbot, chosen);
      return { status: 'added', title: chosen.title, useId: use?.id ?? null };
    }
    const next: PendingPart[] = [
      ...waiting,
      {
        useId: use?.id ?? null,
        partId: from.partId,
        version: from.version,
        part: chosen,
        addedAt: new Date().toISOString(),
      },
    ];
    await this.workingCopy.editField(
      ctx,
      'pendingParts',
      next,
      fieldVersion(ctx.draft.draftConfig.pendingParts),
      BotDraftActor.SYSTEM,
      // Said in builder words by the shelf (TEXTS-MESH5), not as a raw field name.
      { record: false },
    );
    return { status: 'waiting', title: chosen.title, useId: use?.id ?? null };
  }

  /** The parts waiting for Publish, as the shelf panel lists them (index for Take back). */
  async waiting(chatbotId: string) {
    const ctx = await this.workingCopy.forChatbot(
      chatbotId,
      ChatbotMemberRole.VIEWER,
    );
    return (
      workingValue(ctx.draft.draftConfig, 'pendingParts') as PendingPart[]
    ).map((p, index) => ({
      index,
      title: p.part.title,
      kind: p.part.body.kind,
      partId: p.partId,
      addedAt: p.addedAt,
    }));
  }

  /** Takes a waiting part back out before Publish. */
  async removeWaiting(chatbotId: string, index: number): Promise<void> {
    const ctx = await this.workingCopy.forChatbot(
      chatbotId,
      ChatbotMemberRole.EDITOR,
    );
    const waiting = workingValue(
      ctx.draft.draftConfig,
      'pendingParts',
    ) as PendingPart[];
    if (index < 0 || index >= waiting.length) throw new BadRequestException();
    const removed = waiting[index];
    const next = waiting.filter((_, i) => i !== index);
    await this.workingCopy.editField(
      ctx,
      'pendingParts',
      next,
      fieldVersion(ctx.draft.draftConfig.pendingParts),
      BotDraftActor.SYSTEM,
      // Said in builder words by the shelf (TEXTS-MESH5), not as a raw field name.
      { record: false },
    );
    if (removed.useId) {
      await this.shelf.uses.update(
        { id: removed.useId },
        { status: 'removed' },
      );
    }
  }
}
