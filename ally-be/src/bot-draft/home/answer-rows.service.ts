import { BadRequestException, Injectable, Optional } from '@nestjs/common';
import { LimitsService } from 'src/billing/service/limits.service';
import { randomUUID } from 'crypto';
import { DataSource } from 'typeorm';
import { AiService } from '../../ai/service/ai.service';
import { usageContext } from '../../billing/context/usage-context';
import { UsageChannel, UsageKind } from '../../billing/enum/billing.enum';
import { Chatbot } from '../../chatbot/entity/chatbot.entity';
import { ListFieldType } from '../../chatbot/enum/list.enum';
import type { ListDefinitionView } from '../../chatbot/lists/list-definitions.service';
import { ListDefinitionsService } from '../../chatbot/lists/list-definitions.service';
import { ListOwnerService } from '../../chatbot/lists/list-owner.service';
import { ListRecordsService } from '../../chatbot/lists/list-records.service';
import type { ListActor } from '../../chatbot/lists/list-types';
import { offsetOf, todayIn } from '../../chatbot/templates/template-plan';
import type { SetupFill } from '../../chatbot/templates/templates';
import { ExecutionManager } from '../../common/execution/execution-manager';
import { LoggerService } from '../../logger/logger.service';
import { TemplateRegistryService } from '../templates/template-registry.service';

/** The key in an install's `setup_answers` that records what an answer was turned into. */
export const ROWS_ADDED_KEY = '_rows_added';

/** At most this many entries from one answer (ally-ai returns at most this many too). */
export const MAX_ANSWER_ROWS = 30;

/** The details sent to the model: what an owner would type, never a person or a yes/no. */
const SENT_TYPES = new Set<ListFieldType>([
  ListFieldType.TEXT,
  ListFieldType.LONG_TEXT,
  ListFieldType.NUMBER,
  ListFieldType.MONEY,
  ListFieldType.DATE,
  ListFieldType.DATETIME,
  ListFieldType.DURATION,
  ListFieldType.SELECT,
  ListFieldType.PHONE,
  ListFieldType.EMAIL,
  ListFieldType.URL,
]);

export interface RowsPreview {
  list: string;
  listName: string;
  /** Entries that pass the list's own checks, as they would be saved. */
  rows: { values: Record<string, unknown>; timeGuessed: boolean }[];
  /** Entries the model gave that the list refused (a missing detail, a bad value). */
  refused: number;
  /** What couldn't be turned into an entry, in the owner's words. */
  leftover: string;
}

/**
 * UX2 (§3, P5): "Nothing she said is lost." An answer that describes entries ("Tue Thu Sat
 * mornings at the desk, kitchen every day 10:30 to 2:30, pickups on weekends") is turned into
 * entries of its list by ally-ai, checked against the list's own rules (a dry run), and shown for
 * a one-click confirm. Nothing is saved until the owner adds them; once added, the answer says
 * what it became and isn't offered again.
 */
@Injectable()
export class AnswerRowsService {
  private readonly logger = LoggerService.getInstance(AnswerRowsService.name);

  constructor(
    private readonly dataSource: DataSource,
    private readonly ai: AiService,
    private readonly registry: TemplateRegistryService,
    private readonly definitions: ListDefinitionsService,
    private readonly lists: ListOwnerService,
    private readonly records: ListRecordsService,
    // FX2 M4: reading the answer into rows calls the model: an owner-side run.
    @Optional() private readonly limits?: LimitsService,
  ) {}

  async preview(chatbotId: string, key: string): Promise<RowsPreview> {
    const { text, listKey } = await this.answerOf(chatbotId, key);
    const list = await this.definitions.getList(chatbotId, listKey);
    const chatbot = await this.dataSource
      .getRepository(Chatbot)
      .findOneOrFail({ where: { id: chatbotId } });
    await this.limits?.assertOwnerRun(
      chatbot.createdBy,
      `rows:${chatbotId}:${randomUUID()}`,
      'setup',
    );
    const zone = await this.lists.timeZone(chatbot);
    const now = new Date();
    const today = todayIn(zone, now);
    const days = [
      'Sunday',
      'Monday',
      'Tuesday',
      'Wednesday',
      'Thursday',
      'Friday',
      'Saturday',
    ];
    const pad = (n: number) => String(n).padStart(2, '0');
    const fields = list.fields.filter(
      (f) => !f.archived_at && SENT_TYPES.has(f.type),
    );
    const empty: RowsPreview = {
      list: list.key,
      listName: list.name,
      rows: [],
      refused: 0,
      leftover: text,
    };
    let out: Awaited<ReturnType<AiService['builderRows']>>;
    try {
      out = await usageContext.with(
        {
          chatbotId,
          channel: UsageChannel.OWNER,
          runKind: UsageKind.SETUP,
        },
        () =>
          this.ai.builderRows({
            list_name: list.name,
            fields: fields.map((f) => ({
              key: f.key,
              label: f.label,
              type: f.type,
              options: optionsOf(f.options),
            })),
            text,
            today: `${today.y}-${pad(today.m)}-${pad(today.d)} (${days[today.weekday]})`,
            zone,
          }),
      );
    } catch (error) {
      this.logger.warn(
        `Rows for answer ${key} on ${chatbotId} not made: ${error instanceof Error ? error.name : 'error'}`,
      );
      return empty;
    }
    const actor = this.actor();
    const rows: RowsPreview['rows'] = [];
    let refused = 0;
    for (const row of (out?.rows ?? []).slice(0, MAX_ANSWER_ROWS)) {
      const values = valuesFor(list, row.values ?? {}, zone);
      try {
        await this.records.create(chatbotId, list.key, actor, values, {
          dryRun: true,
        });
        rows.push({ values, timeGuessed: Boolean(row.time_guessed) });
      } catch {
        refused += 1;
      }
    }
    return {
      list: list.key,
      listName: list.name,
      rows,
      refused,
      leftover: (out?.leftover ?? '').trim(),
    };
  }

  /** Adds the confirmed entries, all or none, and records it on the answer. */
  async add(
    chatbotId: string,
    key: string,
    rows: Record<string, unknown>[],
  ): Promise<{ added: number; list: string; listName: string }> {
    const { listKey } = await this.answerOf(chatbotId, key);
    const list = await this.definitions.getList(chatbotId, listKey);
    if (!Array.isArray(rows) || !rows.length) {
      throw new BadRequestException('Nothing to add.');
    }
    const picked = rows.slice(0, MAX_ANSWER_ROWS);
    const actor = this.actor();
    await this.dataSource.transaction(async (m) => {
      for (const values of picked) {
        await this.records.create(chatbotId, list.key, actor, values ?? {}, {
          manager: m,
        });
      }
      await m.query(
        `UPDATE chatbot_template_installs
            SET setup_answers = jsonb_set(
                  COALESCE(setup_answers, '{}'::jsonb),
                  ARRAY['${ROWS_ADDED_KEY}'],
                  COALESCE(setup_answers->'${ROWS_ADDED_KEY}', '{}'::jsonb)
                    || jsonb_build_object($2::text, $3::int))
          WHERE id = (SELECT id FROM chatbot_template_installs
                       WHERE chatbot_id = $1 ORDER BY installed_at ASC LIMIT 1)`,
        [chatbotId, key, picked.length],
      );
    });
    return { added: picked.length, list: list.key, listName: list.name };
  }

  /** The owner's answer to a question that can become entries, and its list. */
  private async answerOf(
    chatbotId: string,
    key: string,
  ): Promise<{ text: string; listKey: string }> {
    const [install] = (await this.dataSource.query(
      `SELECT template_id, setup_answers FROM chatbot_template_installs
        WHERE chatbot_id = $1 ORDER BY installed_at ASC LIMIT 1`,
      [chatbotId],
    )) as { template_id: string; setup_answers: Record<string, unknown> }[];
    const found = install
      ? await this.registry.byId(install.template_id)
      : null;
    const question = found?.template.setup.find((q) => q.key === key);
    const answer = install?.setup_answers?.[key];
    const entries = question?.fills.find(
      (f): f is Extract<SetupFill, { to: 'entries' }> => f.to === 'entries',
    );
    const listKey = question?.rows ?? entries?.list;
    if (!question || typeof answer !== 'string' || !answer.trim() || !listKey) {
      throw new BadRequestException({
        errorCode: 'no_rows_answer',
        message: 'That answer can’t be turned into entries.',
      });
    }
    return { text: answer.trim(), listKey: String(listKey) };
  }

  private actor(): ListActor {
    return {
      kind: 'user',
      userId: Number(ExecutionManager.getUserId() ?? 0),
    };
  }
}

/** A choice detail's options, as the list stores them (`{ values: [...] }`). */
function optionsOf(
  options: Record<string, unknown> | null | undefined,
): string[] {
  const values = (options as { values?: unknown } | null)?.values;
  return Array.isArray(values) ? values.map(String).slice(0, 30) : [];
}

/**
 * The model's strings as the list's values: a time "2026-12-01 09:00" in the business's zone, a
 * number as a number; the rest as written. Anything the list rejects is refused by its dry run.
 */
export function valuesFor(
  list: Pick<ListDefinitionView, 'fields'>,
  raw: Record<string, string>,
  zone: string,
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const field of list.fields) {
    const value = raw[field.key]?.trim();
    if (!value) continue;
    switch (field.type) {
      case ListFieldType.DATETIME: {
        const m = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}):(\d{2})/.exec(value);
        if (!m) break;
        const at = new Date(`${m[1]}T${m[2]}:${m[3]}:00Z`);
        out[field.key] = `${m[1]}T${m[2]}:${m[3]}:00${offsetOf(zone, at)}`;
        break;
      }
      case ListFieldType.NUMBER:
      case ListFieldType.MONEY:
      case ListFieldType.DURATION: {
        const n = Number(value.replace(/[₹,\s]/g, ''));
        if (Number.isFinite(n)) out[field.key] = n;
        break;
      }
      default:
        out[field.key] = value;
    }
  }
  return out;
}
