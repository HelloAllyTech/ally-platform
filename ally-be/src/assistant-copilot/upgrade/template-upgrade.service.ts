import {
  ConflictException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, In, IsNull } from 'typeorm';
import { CheckupService } from 'src/bot-draft/checkup/checkup.service';
import { ChatbotCheckupCase } from 'src/bot-draft/entity/chatbot-checkup.entity';
import { ChatbotTemplateInstall } from 'src/bot-draft/entity/chatbot-template-install.entity';
import {
  starterCaseExternalId,
  starterCaseFields,
} from 'src/bot-draft/templates/template.service';
import { ChatbotCapability } from 'src/chatbot/enum/chatbot.enum';
import { sessionsEnabled } from 'src/chatbot/safety/switches';
import { ChatbotAccessService } from 'src/chatbot/service/chatbot-access.service';
import { planInstall } from 'src/chatbot/templates/template-plan';
import { LoggerService } from 'src/logger/logger.service';
import { ChangeActor, ChangeOrigin } from '../enum/assistant-copilot.enum';
import { ConfigRegistryService } from '../service/config-registry.service';
import {
  chosenWrites,
  type InstallRow,
  planUpgrade,
  type UpgradeChange,
  type UpgradeChoice,
  type UpgradePart,
  type UpgradePlan,
  type UpgradeSource,
  upgradeSourceFor,
} from './template-upgrade';

export type UpgradeUnavailable = 'sessions_off' | 'no_template' | 'up_to_date';

export type UpgradeView =
  | { available: false; reason: UpgradeUnavailable }
  | {
      available: true;
      template: { id: string; name: string };
      from: number;
      to: number;
      changes: UpgradeChange[];
      notes: string[];
      checkups: { add: number; pause: number };
    };

export interface UpgradeResult {
  upgraded: boolean;
  applied: { part: UpgradePart; label: string; eventId: string }[];
  kept: UpgradePart[];
  failed: { part: UpgradePart; label: string; message: string }[];
  checkups: { added: number; paused: number; runId: string | null };
  notes: string[];
}

interface Prepared {
  source: UpgradeSource;
  plan: UpgradePlan;
  add: ReturnType<typeof planInstall>['cases'];
  pause: string[];
}

// Starter cases don't depend on the time zone (only list entries do).
const ZONE = 'Asia/Kolkata';

/**
 * SS1 S10: upgrade an assistant set up from a single-session template to its guided-session
 * version, while `ASSISTANT_SESSIONS_ENABLED` is on. Each part is written through the config
 * registry (so History has its before value and Undo works per part, and on a live assistant it
 * waits for Apply like any other change). The new walk-through checkups are added, the old ones the
 * new version dropped are paused (never deleted), and the checkup is run again.
 */
@Injectable()
export class TemplateUpgradeService {
  private readonly logger = LoggerService.getInstance(
    TemplateUpgradeService.name,
  );

  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly access: ChatbotAccessService,
    private readonly registry: ConfigRegistryService,
    @Optional() private readonly checkups?: CheckupService,
  ) {}

  async view(chatbotId: string, userId: number): Promise<UpgradeView> {
    await this.access.assertCan(chatbotId, ChatbotCapability.BUILD, userId);
    const prepared = await this.prepare(chatbotId);
    if ('reason' in prepared) return { available: false, ...prepared };
    const { source, plan, add, pause } = prepared;
    return {
      available: true,
      template: { id: source.templateId, name: source.name },
      from: source.from,
      to: source.to,
      changes: plan.changes,
      notes: plan.notes,
      checkups: { add: add.length, pause: pause.length },
    };
  }

  async apply(
    chatbotId: string,
    userId: number,
    choices: Partial<Record<UpgradePart, UpgradeChoice>> = {},
  ): Promise<UpgradeResult> {
    await this.access.assertCan(chatbotId, ChatbotCapability.BUILD, userId);
    const prepared = await this.prepare(chatbotId);
    if ('reason' in prepared) {
      if (prepared.reason === 'sessions_off') {
        throw new NotFoundException('Guided sessions are not available.');
      }
      throw new ConflictException({
        errorCode: 'upgrade_unavailable',
        message:
          prepared.reason === 'up_to_date'
            ? 'This good bot already has the newest version.'
            : 'This good bot wasn’t set up from a template that can be upgraded.',
      });
    }
    const { source, plan, add, pause } = prepared;

    const writes = chosenWrites(plan, choices);
    const applied: UpgradeResult['applied'] = [];
    const failed: UpgradeResult['failed'] = [];
    for (const change of writes) {
      try {
        const result = await this.registry.write(
          chatbotId,
          change.part,
          change.next,
          {
            actor: ChangeActor.PERSON,
            origin: ChangeOrigin.FORM,
            userId,
            // No confirm: no part an upgrade writes asks first, and one that did would be
            // refused here (and reported) rather than written without the person's click.
            summary: `${change.label}: upgraded to the guided-session version of ${source.name}`,
            // The History says a template upgrade made it, started by this person.
            via: 'template_upgrade',
          },
        );
        applied.push({
          part: change.part,
          label: change.label,
          eventId: result.event.id,
        });
      } catch (error) {
        failed.push({
          part: change.part,
          label: change.label,
          message: messageOf(error),
        });
      }
    }
    const kept = plan.changes
      .filter((c) => !writes.includes(c))
      .map((c) => c.part);

    // Only a complete upgrade is recorded: otherwise it is offered again, with what is left.
    let added = 0;
    let paused = 0;
    if (!failed.length) {
      await this.dataSource.transaction(async (m) => {
        const cases = m.getRepository(ChatbotCheckupCase);
        const [{ max }] = (await m.query(
          `SELECT COALESCE(MAX(position), 99)::int AS max
             FROM chatbot_checkup_cases WHERE chatbot_id = $1`,
          [chatbotId],
        )) as { max: number }[];
        if (add.length) {
          await cases.save(
            add.map((c, i) =>
              cases.create(
                starterCaseFields(
                  chatbotId,
                  source.base.id,
                  c,
                  max + 1 + i,
                  userId,
                ),
              ),
            ),
          );
        }
        if (pause.length) {
          await cases.update(
            { chatbotId, externalId: In(pause), status: 'active' },
            { status: 'paused' },
          );
        }
        await m.getRepository(ChatbotTemplateInstall).save(
          m.getRepository(ChatbotTemplateInstall).create({
            chatbotId,
            templateId: source.templateId,
            templateVersion: source.to,
            templateKind: source.kind,
            setupAnswers: source.setupAnswers,
            added: [],
            skipped: [],
            installedBy: userId,
          }),
        );
      });
      added = add.length;
      paused = pause.length;
    }

    let runId: string | null = null;
    if (!failed.length && this.checkups) {
      try {
        runId = (
          await this.checkups.start(chatbotId, { trigger: 'after_change' })
        ).id;
      } catch (error) {
        // A run refused (the day's limit, the plan's runs) doesn't undo the upgrade.
        this.logger.warn(
          `Upgrade of ${chatbotId}: checkup not started (${messageOf(error)})`,
        );
      }
    }
    this.logger.info(
      `Template ${source.templateId} v${source.from}→v${source.to} on chatbot ${chatbotId}: ${applied.length} written, ${kept.length} kept, ${failed.length} failed, ${added} checkups added, ${paused} paused`,
    );
    return {
      upgraded: !failed.length,
      applied,
      kept,
      failed,
      checkups: { added, paused, runId },
      notes: plan.notes,
    };
  }

  private async prepare(
    chatbotId: string,
  ): Promise<Prepared | { reason: UpgradeUnavailable }> {
    if (!sessionsEnabled()) return { reason: 'sessions_off' };
    const rows = (await this.dataSource.query(
      `SELECT template_id, template_version, template_kind, setup_answers
         FROM chatbot_template_installs WHERE chatbot_id = $1
        ORDER BY installed_at DESC`,
      [chatbotId],
    )) as {
      template_id: string;
      template_version: number | null;
      template_kind: 'code' | 'library';
      setup_answers: Record<string, unknown> | null;
    }[];
    const source = upgradeSourceFor(
      rows.map(
        (r): InstallRow => ({
          templateId: r.template_id,
          templateVersion: r.template_version,
          templateKind: r.template_kind,
          setupAnswers: r.setup_answers ?? {},
        }),
      ),
    );
    if (!source) return { reason: 'no_template' };
    if (source.from >= source.to) return { reason: 'up_to_date' };

    const read = async <T>(name: string, fallback: T): Promise<T> =>
      ((await this.registry.read(chatbotId, name)).value as T) ?? fallback;
    // Good Bots phase 1: the name is a merged lever, { name, nameInChat }; the plan reads the name.
    const name = await read<{ name?: string }>('name', {});
    const current = {
      assistantName: name.name ?? '',
      purpose: await read<string | null>('purpose', null),
      session: await read<unknown>('session', null),
      alwaysRead: await read<string[] | null>('alwaysRead', null),
      instructions: await read('instructions', ''),
      introduction: await read('introduction', ''),
      tone: await read('tone', ''),
      extraNever: await read<string[]>('extraNever', []),
    };
    const documents = (await this.dataSource.query(
      `SELECT d.id, d.title FROM chatbot_documents cd
         JOIN kb_documents d ON d.id = cd.document_id
        WHERE cd.chatbot_id = $1 AND d.archived_at IS NULL`,
      [chatbotId],
    )) as { id: string; title: string }[];
    const plan = planUpgrade(source, current, documents);

    // Starter checkups: the new version's that are missing; the old version's it dropped, paused.
    const answers = source.setupAnswers as never;
    const next = planInstall(source.nextBase, answers, { zone: ZONE }).cases;
    const before = planInstall(source.base, answers, { zone: ZONE }).cases;
    const id = (c: { id: string }) =>
      starterCaseExternalId(source.base.id, c.id);
    const nextIds = new Set(next.map(id));
    const have = await this.dataSource.getRepository(ChatbotCheckupCase).find({
      where: { chatbotId, deletedAt: IsNull() },
      select: ['externalId', 'status'],
    });
    const had = new Set(have.map((c) => c.externalId));
    const active = new Set(
      have.filter((c) => c.status === 'active').map((c) => c.externalId),
    );
    return {
      source,
      plan,
      add: next.filter((c) => !had.has(id(c))),
      pause: before
        .map(id)
        .filter(
          (externalId) => !nextIds.has(externalId) && active.has(externalId),
        ),
    };
  }
}

function messageOf(error: unknown): string {
  const response = (error as { getResponse?: () => unknown }).getResponse?.();
  if (response && typeof response === 'object' && 'message' in response) {
    return String((response as { message: unknown }).message);
  }
  return error instanceof Error ? error.message : 'It could not be changed.';
}
