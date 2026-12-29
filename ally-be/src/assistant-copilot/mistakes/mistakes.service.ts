import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  OnModuleInit,
  Optional,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import type { GoLiveItem } from '../../chatbot/safety/go-live-gate';
import { GoLiveGateService } from '../../chatbot/safety/go-live-gate.service';
import { can } from '../../chatbot/access/chatbot-roles';
import { ChatbotCapability } from '../../chatbot/enum/chatbot.enum';
import { ChatbotAccessService } from '../../chatbot/service/chatbot-access.service';
import {
  ChangeActor,
  ChangeArea,
  ChangeOrigin,
} from '../enum/assistant-copilot.enum';
import { ChangeEventService } from '../service/change-event.service';
import { ConfigRegistryService } from '../service/config-registry.service';
import {
  headsUpFrame,
  newMistakes,
  BLOCKER_FIELDS,
  BLOCKING_MISTAKES,
  CONFIRMABLE_MISTAKES,
  findMistakes,
  Mistake,
  MISTAKE_COPY,
  MISTAKE_KEYS,
  MistakeFacts,
  MistakeKey,
} from './mistakes';

/** A History row's field for a Heads-up left with a reason: `mistake:<key>`. */
export const MISTAKE_FIELD_PREFIX = 'mistake:';

export const LEAVE_REASON_MAX = 300;

export interface MistakeView extends Mistake {
  /** Left with a reason: shown under "Left as is", never as a Heads-up again. */
  left: { reason: string; at: string } | null;
}

export interface MistakesView {
  /** Every finding, the four that block first. */
  mistakes: MistakeView[];
  /** The blocking ones: going live (or an Apply that adds one) waits for these. */
  blocking: MistakeKey[];
}

/**
 * The go-live item each blocking mistake adds. No way to reach a person is the gate's own
 * `human_contact`, on every bot, so it adds nothing.
 */
const GO_LIVE_ITEM_OF: Partial<Record<MistakeKey, GoLiveItem>> = {
  personal_details_in_knowledge: 'private_details',
  pack_mismatch: 'safety_rules_match',
  wrong_country_helplines: 'helplines_checked',
};

const lowerFirst = (line: string): string =>
  line.charAt(0).toLowerCase() + line.slice(1);

/**
 * The findings as the screen shows them: a left one keeps its reason, and a blocker an owner kept
 * (`CONFIRMABLE_MISTAKES`) no longer blocks. The other blockers can't be left.
 */
export function viewOf(
  found: readonly Mistake[],
  left: ReadonlyMap<MistakeKey, { reason: string; at: string }>,
): MistakesView {
  const mistakes = found.map((m) => ({
    ...m,
    left:
      m.blocking && !CONFIRMABLE_MISTAKES.has(m.key)
        ? null
        : (left.get(m.key) ?? null),
  }));
  return {
    mistakes,
    blocking: mistakes.filter((m) => m.blocking && !m.left).map((m) => m.key),
  };
}

const toIso = (value: Date | string | null | undefined): string | null =>
  value ? new Date(value).toISOString() : null;

/**
 * Good Bots phase 3: gathers what the mistakes checklist reads (`mistakes.ts`) from what's already
 * stored, and keeps the ones a builder left with a reason, as History rows.
 */
@Injectable()
export class MistakesService implements OnModuleInit {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly registry: ConfigRegistryService,
    private readonly changes: ChangeEventService,
    private readonly access: ChatbotAccessService,
    @Optional() private readonly gate?: GoLiveGateService,
  ) {}

  /**
   * The four that block going live do so on every path, through the go-live gate; the gate also
   * runs the Apply check for the form's Apply, which can't reach this module.
   */
  onModuleInit(): void {
    this.gate?.registerApplyCheck((chatbotId, fields) =>
      this.assertApplyAddsNone(chatbotId, fields),
    );
    this.gate?.registerMistakeItems(async (chatbotId) =>
      (await this.check(chatbotId)).mistakes
        .filter((m) => m.blocking && !m.left)
        .flatMap((m) => {
          const item = GO_LIVE_ITEM_OF[m.key];
          return item
            ? [
                {
                  item,
                  ...(m.detail ? { detail: m.detail } : {}),
                  ...(m.oneClick ? { fix: m.oneClick } : {}),
                },
              ]
            : [];
        }),
    );
  }

  async facts(
    chatbotId: string,
    as: 'after_apply' | 'live' = 'after_apply',
  ): Promise<MistakeFacts> {
    const q = <T>(sql: string): Promise<T[]> =>
      this.dataSource.query(sql, [chatbotId]) as Promise<T[]>;
    const [values, [bot], [docs], [cases], [run], [change], [wa], [draft]] =
      await Promise.all([
        this.registry.partValues(chatbotId, { as }),
        q<{
          status: string;
          last_tested_at: Date | null;
          settings: Record<string, unknown> | null;
        }>(
          `SELECT status, last_tested_at, settings FROM chatbots WHERE id = $1`,
        ),
        // Everything it answers from (template knowledge, notes and learned facts included), and
        // its own documents held for details about private people.
        q<{ sources: number; held: number }>(
          `SELECT count(*) FILTER (WHERE status = 'indexed')::int AS sources,
                  count(*) FILTER (WHERE status = 'needs_review' OR pii_review = 'needs_review')::int AS held
             FROM kb_documents
            WHERE owner_chatbot_id = $1 AND archived_at IS NULL`,
        ),
        q<{ n: number }>(
          `SELECT count(*)::int AS n FROM chatbot_checkup_cases WHERE chatbot_id = $1`,
        ),
        q<{ at: Date | null }>(
          `SELECT max(finished_at) AS at FROM chatbot_checkup_runs
            WHERE chatbot_id = $1 AND status = 'done'`,
        ),
        q<{ at: Date | null }>(
          `SELECT max("at") AS at FROM assistant_change_events
            WHERE "chatbotId" = $1 AND area IN ('setting', 'knowledge')
              AND "undoneBy" IS NULL AND state <> 'discarded'`,
        ),
        q<{ n: number }>(
          `SELECT count(*)::int AS n FROM connectors
            WHERE chatbot_id = $1 AND type = 'whatsapp' AND "deletedAt" IS NULL`,
        ),
        // FX20 B-C12: the industry setup classified, which the pack was chosen from.
        q<{ industry: string | null }>(
          `SELECT industry FROM bot_drafts WHERE chatbot_id = $1
            ORDER BY "updatedAt" DESC LIMIT 1`,
        ),
      ]);
    const settings = (bot?.settings ?? {}) as MistakeFacts['helplines'];
    return {
      values,
      helplines: {
        helplineNumbers: settings.helplineNumbers ?? null,
        helplineSource: settings.helplineSource ?? null,
        helplineConfirmedAt: settings.helplineConfirmedAt ?? null,
      },
      knowledgeSources: Number(docs?.sources ?? 0),
      privateDetails: Number(docs?.held ?? 0),
      checkups: { cases: Number(cases?.n ?? 0), lastRunAt: toIso(run?.at) },
      lastChangeAt: toIso(change?.at),
      tried: Boolean(bot?.last_tested_at),
      whatsappConnected: Number(wa?.n ?? 0) > 0,
      // Gone live (live or paused): changes wait for Apply.
      live: Boolean(bot) && bot.status !== 'draft',
      industry: draft?.industry ?? null,
    };
  }

  async check(chatbotId: string): Promise<MistakesView> {
    const [found, left] = await Promise.all([
      this.facts(chatbotId).then(findMistakes),
      this.leftReasons(chatbotId),
    ]);
    return viewOf(found, left);
  }

  /**
   * The blocking mistakes an Apply would bring in: found with the waiting changes applied, and not
   * on what customers get now. `fields`: applying only these; a blocker counts then only when one
   * of them is a field that can bring it in. A draft has no Apply: nothing.
   */
  async addedByApply(
    chatbotId: string,
    fields?: readonly string[],
  ): Promise<Mistake[]> {
    const after = await this.facts(chatbotId);
    if (!after.live) return [];
    const [now, left] = await Promise.all([
      this.facts(chatbotId, 'live'),
      this.leftReasons(chatbotId),
    ]);
    const before = new Set(viewOf(findMistakes(now), left).blocking);
    const blocking = new Set(viewOf(findMistakes(after), left).blocking);
    return findMistakes(after).filter(
      (m) =>
        blocking.has(m.key) &&
        !before.has(m.key) &&
        (!fields?.length ||
          (BLOCKER_FIELDS[m.key] ?? []).some((f) => fields.includes(f))),
    );
  }

  /** Refuses an Apply that would bring in one of the four that block going live. */
  async assertApplyAddsNone(
    chatbotId: string,
    fields?: readonly string[],
  ): Promise<void> {
    const added = await this.addedByApply(chatbotId, fields);
    if (!added.length) return;
    throw new ConflictException({
      errorCode: 'apply_adds_mistake',
      // COPY: needs approval
      message: `Not applied: ${lowerFirst(added[0].what)}. Fix it first, then apply.`,
      details: {
        mistakes: added.map((m) => ({
          key: m.key,
          what: m.what,
          fix: m.fix,
        })),
      },
    });
  }

  /** The fields the waiting changes with these ids would apply (a lever's parts go together). */
  async fieldsOfWaiting(
    chatbotId: string,
    ids?: readonly string[],
  ): Promise<string[] | undefined> {
    if (!ids?.length) return undefined;
    const rows = await this.changes.waiting(chatbotId);
    const groups = new Set(
      rows
        .filter((row) => ids.includes(row.id))
        .map((row) => row.detail?.group)
        .filter((group): group is string => typeof group === 'string'),
    );
    return rows
      .filter(
        (row) =>
          ids.includes(row.id) || groups.has(row.detail?.group as string),
      )
      .map((row) => String(row.field ?? ''));
  }

  /**
   * Runs a change and returns the Heads-up cards for the mistakes it brought in (the card Approve,
   * the form's saves). The check never stops the change: when it can't run, no cards.
   */
  async aroundChange<T>(
    chatbotId: string,
    change: () => Promise<T>,
  ): Promise<{ result: T; headsUps: Record<string, unknown>[] }> {
    const before = await this.open(chatbotId).catch(() => null);
    const result = await change();
    if (!before) return { result, headsUps: [] };
    const after = await this.open(chatbotId).catch(() => null);
    return {
      result,
      headsUps: after
        ? newMistakes(before, after).map((m) => headsUpFrame(m, 'after_change'))
        : [],
    };
  }

  /** The Heads-ups still to show: found, and not left with a reason. */
  async open(chatbotId: string): Promise<MistakeView[]> {
    return (await this.check(chatbotId)).mistakes.filter((m) => !m.left);
  }

  /**
   * Leave it, with a reason History keeps. The four that block can't be left.
   */
  async leave(
    chatbotId: string,
    key: string,
    reason: string,
    userId: number,
  ): Promise<void> {
    if (!(MISTAKE_KEYS as readonly string[]).includes(key)) {
      throw new BadRequestException({ errorCode: 'unknown_mistake' });
    }
    const mistake = key as MistakeKey;
    if (BLOCKING_MISTAKES.has(mistake) && !CONFIRMABLE_MISTAKES.has(mistake)) {
      throw new BadRequestException({
        errorCode: 'mistake_blocks_go_live',
        // COPY: needs approval
        message: 'This one has to be fixed before it goes live.',
      });
    }
    // A blocker read from words (the rules a purpose calls for) may be wrong: its owner can say so.
    if (BLOCKING_MISTAKES.has(mistake)) {
      const { roles } = await this.access.assertCan(
        chatbotId,
        ChatbotCapability.BUILD,
        userId,
      );
      if (!can(roles, ChatbotCapability.MANAGE_PEOPLE)) {
        throw new ForbiddenException({
          errorCode: 'owner_only',
          // COPY: needs approval
          message:
            'Only an owner can keep these rules. Ask an owner, or fix it.',
        });
      }
    }
    const said = reason.trim().slice(0, LEAVE_REASON_MAX);
    if (!said) {
      throw new BadRequestException({
        errorCode: 'reason_required',
        // COPY: needs approval
        message: 'Say why you’re leaving it, so your team knows.',
      });
    }
    await this.changes.record({
      chatbotId,
      area: ChangeArea.ACTIVITY,
      origin: ChangeOrigin.FORM,
      actor: ChangeActor.PERSON,
      userId,
      field: `${MISTAKE_FIELD_PREFIX}${mistake}`,
      label: MISTAKE_COPY[mistake].what,
      // COPY: needs approval
      summary: `Left as is: ${MISTAKE_COPY[mistake].what.toLowerCase()}`,
      reason: said,
      detail: { mistake, left: true },
    });
  }

  private async leftReasons(
    chatbotId: string,
  ): Promise<Map<MistakeKey, { reason: string; at: string }>> {
    const rows = (await this.dataSource.query(
      `SELECT DISTINCT ON (field) field, reason, "at"
         FROM assistant_change_events
        WHERE "chatbotId" = $1 AND area = 'activity' AND field LIKE '${MISTAKE_FIELD_PREFIX}%'
          AND "undoneBy" IS NULL
        ORDER BY field, "at" DESC`,
      [chatbotId],
    )) as { field: string; reason: string | null; at: Date }[];
    const out = new Map<MistakeKey, { reason: string; at: string }>();
    for (const row of rows) {
      const key = row.field.slice(MISTAKE_FIELD_PREFIX.length) as MistakeKey;
      if (!(MISTAKE_KEYS as readonly string[]).includes(key)) continue;
      out.set(key, {
        reason: row.reason ?? '',
        at: new Date(row.at).toISOString(),
      });
    }
    return out;
  }
}
