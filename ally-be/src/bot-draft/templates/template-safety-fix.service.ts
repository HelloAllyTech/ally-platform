import { Injectable, NotFoundException, Optional } from '@nestjs/common';
import {
  assertConfirmed,
  ConfirmFields,
  ConfirmPlan,
  confirmPlan,
} from 'src/common/confirmed-action/confirmed-action';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, In, IsNull } from 'typeorm';
import {
  ChangeActor,
  ChangeArea,
  ChangeOrigin,
} from '../../assistant-copilot/enum/assistant-copilot.enum';
import {
  ASSISTANT_CHANGE,
  type AssistantChangeInput,
} from '../../assistant-copilot/type/change-event.type';
import { assistantZone } from '../../chatbot/agent-tools/list-tools';
import { Chatbot } from '../../chatbot/entity/chatbot.entity';
import type { ChatbotSettingsOverride } from '../../chatbot/type/chatbot.type';
import { planInstall } from '../../chatbot/templates/template-plan';
import type { UseCaseTemplate } from '../../chatbot/templates/templates';
import { ExecutionManager } from '../../common/execution/execution-manager';
import { LoggerService } from '../../logger/logger.service';
import { AssistantTemplate } from '../entity/assistant-template.entity';
import { ChatbotCheckupCase } from '../entity/chatbot-checkup.entity';
import { ChatbotTemplateInstall } from '../entity/chatbot-template-install.entity';
import { SafetyPackId } from '../enum/bot-draft.enum';
import { packFor } from '../safety-pack/safety-packs';
import { syncDraftPack } from '../safety-pack/sync-draft-pack';
import {
  type BotSafetyFixPlan,
  planSafetyFix,
  SAFETY_FIX_LABEL,
  safetyFixParts,
  safetyFixSentence,
  starterCaseId,
} from './safety-fix';
import { builtInTemplates } from './template-registry.service';
import { starterCaseFields } from './template.service';

/** What a safety fix does, across every bot set up from the template. */
export interface SafetyFixView {
  key: string;
  name: string;
  version: number;
  /** In plain words, the parts of the live version that are a safety fix for some bot. */
  parts: string[];
  bots: {
    chatbotId: string;
    name: string;
    outcome: BotSafetyFixPlan['outcome'];
    heldBecause: BotSafetyFixPlan['heldBecause'];
    /** What it gets (push) or would get (held), in plain words. */
    changes: string[];
  }[];
  counts: { push: number; already: number; held: number };
  /** FX17 A: the push reaches `counts.push` bots; the write repeats this count and token. */
  confirm: ConfirmPlan;
}

/**
 * Good Bots phase 4, upgrades by recipe: pushes a template's safety fix to the bots set up from
 * it (`safety-fix.ts` decides; this reads and writes). Staff see the preview in Templates admin,
 * then push. Each pushed bot is changed on the live bot and its open draft in one transaction, and
 * its History says Ally did it and why; a held bot gets a History line saying what is waiting and
 * why, and nothing else. Its check-ups run again on their own schedule, and the owner sees them.
 *
 * Each bot is compared with the version it was set up from, so an owner's edit is told apart from
 * the template's own value.
 */
@Injectable()
export class TemplateSafetyFixService {
  private readonly logger = LoggerService.getInstance(
    TemplateSafetyFixService.name,
  );

  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    @Optional() private readonly emitter?: EventEmitter2,
  ) {}

  preview(key: string): Promise<SafetyFixView> {
    return this.run(key, false);
  }

  push(key: string, confirm?: ConfirmFields): Promise<SafetyFixView> {
    return this.run(key, true, confirm);
  }

  private async run(
    key: string,
    write: boolean,
    confirm?: ConfirmFields,
  ): Promise<SafetyFixView> {
    const live = await this.dataSource
      .getRepository(AssistantTemplate)
      .findOne({ where: { templateKey: key, status: 'published' } });
    if (!live) {
      throw new NotFoundException({
        errorCode: 'template_not_live',
        message:
          'A safety fix is pushed from the live version. Publish it first.',
      });
    }
    const next = live.manifest;
    const installs = await this.latestInstalls(key);
    const sources = new Map<string, UseCaseTemplate | null>();
    const plans: BotSafetyFixPlan[] = [];
    const installsOf = new Map<string, ChatbotTemplateInstall>();
    const partsSeen = new Set<string>();
    for (const install of installs) {
      const from = await this.installedFrom(
        key,
        install.templateVersion,
        sources,
      );
      // From the live version already, or from one we can't read: nothing to compare.
      if (!from || install.templateVersion === live.version) continue;
      if (!safetyFixParts(from, next).length) continue;
      const bot = await this.botState(install.chatbotId, key);
      if (!bot) continue;
      const plan = planSafetyFix(key, from, next, bot);
      plan.parts
        .filter((p) => p.outcome !== 'already')
        .forEach((p) => partsSeen.add(SAFETY_FIX_LABEL[p.part]));
      installsOf.set(plan.chatbotId, install);
      plans.push(plan);
    }
    // FX17 A: the plan first, then the write: it reaches exactly the bots the preview named.
    const pushIds = plans
      .filter((p) => p.outcome === 'push')
      .map((p) => p.chatbotId)
      .sort();
    const scope = `${key}:${live.version}:${pushIds.join(',')}`;
    if (write) {
      assertConfirmed('template.safety-fix', pushIds.length, confirm, scope);
      for (const plan of plans) {
        if (plan.outcome === 'push') {
          await this.apply(
            plan,
            next,
            installsOf.get(plan.chatbotId)!,
            live.version,
          );
        }
        if (plan.outcome !== 'already') {
          this.tell(plan, next.name, live.version);
        }
      }
      const held = plans.filter((p) => p.outcome === 'held').length;
      this.logger.info(
        `Safety fix ${key} v${live.version}: pushed to ${plans.filter((p) => p.outcome === 'push').length}, held on ${held}`,
      );
    }
    return {
      key,
      name: next.name,
      version: live.version,
      parts: [...partsSeen],
      bots: plans
        .filter((p) => p.outcome !== 'already')
        .map((p) => ({
          chatbotId: p.chatbotId,
          name: p.name,
          outcome: p.outcome,
          heldBecause: p.heldBecause,
          changes: p.parts
            .filter((x) => x.outcome !== 'already')
            .map((x) => SAFETY_FIX_LABEL[x.part]),
        })),
      counts: {
        push: plans.filter((p) => p.outcome === 'push').length,
        already: plans.filter((p) => p.outcome === 'already').length,
        held: plans.filter((p) => p.outcome === 'held').length,
      },
      confirm: confirmPlan('template.safety-fix', scope, pushIds.length),
    };
  }

  /** Each bot's newest install of this template. */
  private async latestInstalls(key: string): Promise<ChatbotTemplateInstall[]> {
    const rows = await this.dataSource
      .getRepository(ChatbotTemplateInstall)
      .find({
        where: { templateId: key, templateKind: 'code' },
        order: { installedAt: 'DESC' },
      });
    const seen = new Set<string>();
    return rows.filter((r) =>
      seen.has(r.chatbotId) ? false : (seen.add(r.chatbotId), true),
    );
  }

  /** The manifest a bot was set up from: a stored version, or the built-in's code (null). */
  private async installedFrom(
    key: string,
    version: number | null | undefined,
    cache: Map<string, UseCaseTemplate | null>,
  ): Promise<UseCaseTemplate | null> {
    const id = String(version ?? 'code');
    if (!cache.has(id)) {
      const manifest =
        version == null
          ? (builtInTemplates().find((t) => t.id === key) ?? null)
          : ((
              await this.dataSource
                .getRepository(AssistantTemplate)
                .findOne({ where: { templateKey: key, version } })
            )?.manifest ?? null);
      cache.set(id, manifest);
    }
    return cache.get(id) ?? null;
  }

  private async botState(chatbotId: string, key: string) {
    const chatbot = await this.dataSource
      .getRepository(Chatbot)
      .findOne({ where: { id: chatbotId } });
    if (!chatbot) return null;
    const settings: ChatbotSettingsOverride = chatbot.settings ?? {};
    const cases = await this.dataSource.getRepository(ChatbotCheckupCase).find({
      where: { chatbotId, deletedAt: IsNull() },
      select: ['externalId'],
    });
    const [failing] = (await this.dataSource.query(
      `WITH latest AS (
         SELECT id FROM chatbot_checkup_runs
          WHERE chatbot_id = $1 AND suite IS NULL AND status = 'done' AND only = 'all'
          ORDER BY started_at DESC LIMIT 1)
       SELECT count(DISTINCT r.case_id)::int AS n
         FROM chatbot_checkup_results r
         JOIN chatbot_checkup_cases c ON c.id = r.case_id
        WHERE r.run_id = (SELECT id FROM latest)
          AND r.verdict = 'fail' AND c.tier = 'must_pass' AND c.deleted_at IS NULL`,
      [chatbotId],
    )) as { n: number }[];
    return {
      chatbotId,
      name: chatbot.name,
      pack: (chatbot.safetyPack as SafetyPackId | null) ?? null,
      handOver: settings.abilities?.hand_over === 'do_it',
      memoryOn: Boolean(settings.memory?.on),
      checkupExternalIds: new Set(
        cases
          .map((c) => c.externalId)
          .filter((x): x is string =>
            Boolean(x?.startsWith(`template:${key}:`)),
          ),
      ),
      failingMustPass: failing?.n ?? 0,
    };
  }

  /** Writes a pushed fix: the live bot and its open draft together. */
  private async apply(
    plan: BotSafetyFixPlan,
    next: UseCaseTemplate,
    install: ChatbotTemplateInstall,
    version: number,
  ): Promise<void> {
    const by = Number(ExecutionManager.getUserId() ?? 0) || null;
    const pushes = new Set(
      plan.parts.filter((p) => p.outcome === 'push').map((p) => p.part),
    );
    await this.dataSource.transaction(async (m) => {
      const [row] = (await m.query(
        `SELECT settings, safety_pack AS "safetyPack", rules FROM chatbots WHERE id = $1 FOR UPDATE`,
        [plan.chatbotId],
      )) as {
        settings: ChatbotSettingsOverride | null;
        safetyPack: string | null;
        rules: Chatbot['rules'] | null;
      }[];
      if (!row) return;
      const settings: ChatbotSettingsOverride = { ...(row.settings ?? {}) };
      if (pushes.has('hand_over')) {
        settings.abilities = {
          ...(settings.abilities ?? {}),
          hand_over: 'do_it',
        };
      }
      if (pushes.has('memory')) {
        settings.memory = {
          ...(settings.memory ?? {}),
          on: false,
          notice: null,
        };
      }
      await m.query(`UPDATE chatbots SET settings = $2::jsonb WHERE id = $1`, [
        plan.chatbotId,
        JSON.stringify(settings),
      ]);
      if (pushes.has('pack') && plan.pack) {
        const pack = packFor(plan.pack)!;
        const packChange = {
          from: row.safetyPack ?? null,
          to: pack.id,
          reason: `Safety fix from the ${next.name} template, version ${version}`,
          lessStrict: false,
          at: new Date().toISOString(),
          by,
        };
        await m.getRepository(Chatbot).update({ id: plan.chatbotId }, {
          safetyPack: pack.id,
          safetyPackVersion: pack.version,
          rules: { ...(row.rules ?? { never: [] }), packChange },
        } as never);
        // The open draft carries the pack too, so a later Apply can't put the old one back.
        await syncDraftPack(m, plan.chatbotId, pack.id, packChange as never);
      }
      if (plan.addCases.length) {
        const zone = assistantZone({ timeZone: settings.timeZone });
        const filled = planInstall(next, install.setupAnswers as never, {
          zone,
        }).cases.filter((c) => plan.addCases.some((a) => a.id === c.id));
        const [{ max }] = (await m.query(
          `SELECT COALESCE(MAX(position), 99)::int AS max
             FROM chatbot_checkup_cases WHERE chatbot_id = $1`,
          [plan.chatbotId],
        )) as { max: number }[];
        const repo = m.getRepository(ChatbotCheckupCase);
        const had = new Set(
          (
            await repo.find({
              where: {
                chatbotId: plan.chatbotId,
                externalId: In(filled.map((c) => starterCaseId(next.id, c.id))),
              },
              select: ['externalId'],
            })
          ).map((c) => c.externalId),
        );
        const rows = filled
          .filter((c) => !had.has(starterCaseId(next.id, c.id)))
          .map((c, i) =>
            repo.create(
              starterCaseFields(plan.chatbotId, next.id, c, max + 1 + i, by),
            ),
          );
        if (rows.length) await repo.save(rows);
      }
    });
  }

  /** The owner's History says what Ally did, or what is waiting for them and why. */
  private tell(plan: BotSafetyFixPlan, templateName: string, version: number) {
    const input: AssistantChangeInput = {
      chatbotId: plan.chatbotId,
      area: ChangeArea.ACTIVITY,
      origin: ChangeOrigin.SYSTEM,
      actor: ChangeActor.SYSTEM,
      userId: Number(ExecutionManager.getUserId() ?? 0) || null,
      field: 'template_safety_fix',
      label: 'Safety fix',
      summary: safetyFixSentence(templateName, version, plan),
      detail: {
        kind: 'template_safety_fix',
        outcome: plan.outcome,
        heldBecause: plan.heldBecause,
        version,
      },
    };
    this.emitter?.emit(ASSISTANT_CHANGE, input);
  }
}
