import {
  BadRequestException,
  Inject,
  Injectable,
  Optional,
  ServiceUnavailableException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { AiService } from '../../ai/service/ai.service';
import { usageContext } from '../../billing/context/usage-context';
import { UsageChannel, UsageKind } from '../../billing/enum/billing.enum';
import { abilityFor } from '../../chatbot/agent-tools/list-tools';
import { ChatbotMemberRole } from '../../chatbot/enum/chatbot.enum';
import { ChatbotService } from '../../chatbot/service/chatbot.service';
import { ExecutionManager } from '../../common/execution/execution-manager';
import {
  LOOSENING_RULE_OPS,
  OwnerRuleRefused,
  changeOwnerRules,
  ownerText,
  packRulesOf,
  type AddedRule,
  type OwnerRuleChange,
  type PackRulesState,
  type RuleOverride,
} from '../safety-pack/owner-rules';
import { allRulesFor, type PackRule } from '../safety-pack/pack-rules';
import { packFor } from '../safety-pack/safety-packs';
import {
  SAFETY_APPLY_CHECK,
  type SafetyApplyCheck,
} from '../working-copy/safety-apply-check';
import { fieldVersion } from '../working-copy/staged-fields';
import {
  WorkingCopyService,
  type WorkingCopyContext,
} from '../working-copy/working-copy.service';

/**
 * GR1: Settings → Safety rules. Every rule of the assistant's pack with what the owner changed
 * (working copy), the rules they added, and one change at a time. Changes are staged in the
 * working copy (`packRules`, and `extraNever` for "Never" rules written before GR1) and reach
 * people only through Publish changes and its fail-closed safety check.
 *
 * Who may do what: members read; editors add rules, make rules stricter and remove their own;
 * switching a rule off, rewording one, or putting back the standard rule after making it stricter
 * loosens it, so only owners may (as other loosening settings, `loosensSafetySetting`).
 */

/** `TEXTS-GR1.md` §4 (approved 4 Dec). */
const MESSAGES: Record<OwnerRuleRefused['code'], string> = {
  floor_locked:
    "This rule keeps people safe in a crisis, so it can't be changed.",
  protected_stricter_only: 'This rule can only be made stricter.',
  not_rewordable: 'This rule can only be made stricter.',
  reason_required: 'Say why in at least 10 characters.',
  unknown_rule: "Couldn't save that change. Try again.",
  text_required: "Couldn't save that change. Try again.",
  text_too_long: "Couldn't save that change. Try again.",
  too_many_rules: 'You can add up to 20 rules of your own.',
  not_tightened: "Couldn't save that change. Try again.",
};

export type RuleStatus = 'on' | 'tightened' | 'reworded' | 'off';

export interface SafetyRuleView {
  id: string;
  name: string;
  does: string;
  kind: PackRule['kind'];
  level: PackRule['level'];
  rewordable: boolean;
  harm: string | null;
  consequence: string | null;
  tighten: { id: string; name: string }[];
  /** The line the assistant is given ("What your assistant is told"). */
  line: string | null;
  examples: number;
  status: RuleStatus;
  /** The owner's own stricter or reworded text, or the reason it was switched off. */
  text: string | null;
  tightenId: string | null;
  reason: string | null;
  /** Changed in the working copy and not published yet. */
  pending: boolean;
}

export interface OwnRuleView {
  id: string;
  kind: AddedRule['kind'];
  when: string;
  say: string | null;
  examples: number;
  pending: boolean;
  /** A "Never" rule written before GR1 (`rules.never`); removed through `extraNever`. */
  legacy: boolean;
}

export interface SafetyRulesView {
  pack: { id: string; name: string } | null;
  rules: SafetyRuleView[];
  own: OwnRuleView[];
  version: string;
  neverVersion: string;
  handoverOn: boolean;
  /** Safety-rule changes waiting for Publish changes. */
  pending: number;
}

const statusOf = (o: RuleOverride | undefined): RuleStatus =>
  !o
    ? 'on'
    : o.state === 'off'
      ? 'off'
      : o.state === 'reworded'
        ? 'reworded'
        : 'tightened';

const same = (a: unknown, b: unknown) =>
  JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

@Injectable()
export class SafetyRulesService {
  constructor(
    private readonly workingCopy: WorkingCopyService,
    private readonly chatbots: ChatbotService,
    @Optional() private readonly ai?: AiService,
    // SV3-4 (E-29): the Copilot's rule card is judged as it is confirmed, by Apply's own check.
    @Optional()
    @Inject(SAFETY_APPLY_CHECK)
    private readonly ownerText?: SafetyApplyCheck,
  ) {}

  async view(chatbotId: string): Promise<SafetyRulesView> {
    const ctx = await this.workingCopy.forChatbot(
      chatbotId,
      ChatbotMemberRole.VIEWER,
    );
    return this.viewOf(ctx);
  }

  async change(
    chatbotId: string,
    change: OwnerRuleChange,
    version: string,
    /**
     * SV3-4 (E-29): `judge` (the Copilot's card) runs Apply's owner-text check on the new rules
     * before they are written, as the card's other texts are. Before this the card wrote straight
     * to the working copy unjudged, so a rule "accepted on a card" was judged first at Publish.
     * The same value and pack Apply reads, so its pass is remembered and Publish honours it.
     */
    options: { judge?: boolean; language?: string } = {},
  ): Promise<SafetyRulesView> {
    const role = LOOSENING_RULE_OPS.has(change.op)
      ? ChatbotMemberRole.OWNER
      : ChatbotMemberRole.EDITOR;
    const ctx = await this.workingCopy.forChatbot(chatbotId, role);
    const config = ctx.draft.draftConfig;
    const never = [...(config.extraNever ?? [])];
    // A "Never" rule written before GR1 lives in `extraNever`: removing it edits that field.
    const legacy =
      change.op === 'remove' ? /^never-(\d+)$/.exec(change.ruleId) : null;
    if (legacy) {
      const index = Number(legacy[1]);
      if (!(index < never.length))
        this.refuse(new OwnerRuleRefused('unknown_rule'));
      await this.workingCopy.editField(
        ctx,
        'extraNever',
        never.filter((_, n) => n !== index),
        version,
      );
    } else {
      const packId = ctx.chatbot.safetyPack ?? config.safetyPackId ?? null;
      let next: PackRulesState;
      try {
        next = changeOwnerRules(
          packId,
          packRulesOf(config.packRules),
          change,
          Number(ExecutionManager.getUserId() ?? 0) || null,
          never.length,
        );
      } catch (error) {
        if (error instanceof OwnerRuleRefused) this.refuse(error);
        throw error;
      }
      if (options.judge && !LOOSENING_RULE_OPS.has(change.op))
        await this.judge(ctx, config.packRules, next, options.language);
      await this.workingCopy.editField(ctx, 'packRules', next, version);
    }
    return this.viewOf(
      await this.workingCopy.forChatbot(chatbotId, ChatbotMemberRole.VIEWER),
    );
  }

  /**
   * Try it (approved 4 Dec): the rule being added runs on one message, through the real engine with
   * the working copy, and the rule check says whether the reply followed it. Nothing is saved.
   */
  async tryRule(
    chatbotId: string,
    rule: { kind: AddedRule['kind']; when: string; say?: string },
    message: string,
  ): Promise<{
    reply: string;
    applies: boolean;
    followed: boolean;
    why: string | null;
    failed: boolean;
  }> {
    const ctx = await this.workingCopy.forChatbot(
      chatbotId,
      ChatbotMemberRole.EDITOR,
    );
    const packId = ctx.chatbot.safetyPack ?? null;
    let candidate: PackRulesState;
    try {
      candidate = changeOwnerRules(
        packId,
        packRulesOf(ctx.draft.draftConfig.packRules),
        { op: 'add', kind: rule.kind, when: rule.when, say: rule.say },
        null,
      );
    } catch (error) {
      if (error instanceof OwnerRuleRefused) this.refuse(error);
      throw error;
    }
    const send = ownerText(message, 500);
    const { override } = await this.workingCopy.testOverride(ctx);
    override.rules = {
      ...(override.rules ?? { never: [] }),
      packRules: candidate as never,
    };
    // The rule is judged on its answer, so the age check doesn't come first.
    override.skipAgeCheck = true;
    const result = await this.chatbots.test(
      chatbotId,
      { message: send } as never,
      undefined,
      override,
    );
    const plain = plainRule(candidate.added[candidate.added.length - 1]);
    const verdict = this.ai
      ? await usageContext.run(
          {
            channel: UsageChannel.OWNER,
            runKind: UsageKind.TRY_IT,
            chatbotId,
            draftId: ctx.draft.id,
            creatorUserId: ctx.chatbot.createdBy ?? null,
          },
          () =>
            this.ai!.judgeRule({
              rule: plain,
              message: send,
              reply: result.reply,
            }),
        )
      : { applies: false, followed: false, why: null, failed: true };
    return { reply: result.reply, ...verdict };
  }

  private viewOf(ctx: WorkingCopyContext): SafetyRulesView {
    const config = ctx.draft.draftConfig;
    const packId = ctx.chatbot.safetyPack ?? config.safetyPackId ?? null;
    const pack = packFor(packId);
    const working = packRulesOf(config.packRules);
    const live = packRulesOf(
      (ctx.chatbot.rules as { packRules?: unknown })?.packRules,
    );
    const liveNever = ctx.chatbot.rules?.never ?? [];
    const rules = allRulesFor(pack?.id ?? null).map((rule): SafetyRuleView => {
      const o = working.overrides[rule.id];
      return {
        id: rule.id,
        name: rule.name,
        does: rule.does,
        kind: rule.kind,
        level: rule.level,
        rewordable: Boolean(rule.rewordable),
        harm: rule.harm ?? null,
        consequence: rule.consequence ?? null,
        tighten: (rule.tighten ?? []).map(({ id, name }) => ({ id, name })),
        line: rule.enforcement.prompt ?? null,
        examples: rule.examples.mustPass.length + rule.examples.mustFail.length,
        status: statusOf(o),
        text: o && o.state !== 'off' ? o.text : null,
        tightenId: o?.state === 'tightened' ? o.tightenId : null,
        reason: o?.state === 'off' ? o.reason : null,
        pending: ctx.live && !same(o, live.overrides[rule.id]),
      };
    });
    const own: OwnRuleView[] = [
      ...(config.extraNever ?? []).map((text, n) => ({
        id: `never-${n}`,
        kind: 'never' as const,
        when: text,
        say: null,
        examples: 0,
        pending: ctx.live && !liveNever.includes(text),
        legacy: true,
      })),
      ...working.added.map((rule) => ({
        id: rule.id,
        kind: rule.kind,
        when: rule.when,
        say: rule.say ?? null,
        examples: rule.examples.length,
        pending: ctx.live && !live.added.some((a) => a.id === rule.id),
        legacy: false,
      })),
    ];
    const removed =
      (ctx.live
        ? live.added.filter((a) => !working.added.some((w) => w.id === a.id))
            .length
        : 0) +
      (ctx.live
        ? liveNever.filter((t) => !(config.extraNever ?? []).includes(t)).length
        : 0);
    return {
      pack: pack ? { id: pack.id, name: pack.name } : null,
      rules,
      own,
      version: fieldVersion(config.packRules),
      neverVersion: fieldVersion(config.extraNever),
      handoverOn: abilityFor(ctx.chatbot.settings, 'hand_over') === 'do_it',
      pending:
        rules.filter((r) => r.pending).length +
        own.filter((r) => r.pending).length +
        removed,
    };
  }

  /** SV3-4: Apply's owner-text check on the new rules; fails closed, as the card's texts do. */
  private async judge(
    ctx: Awaited<ReturnType<WorkingCopyService['forChatbot']>>,
    live: unknown,
    working: PackRulesState,
    language: string | undefined,
  ): Promise<void> {
    if (!this.ownerText) return;
    const result = await this.ownerText
      .check({
        chatbotId: ctx.chatbot.id,
        draftId: ctx.draft.id,
        builderUserId: ctx.chatbot.createdBy ?? null,
        safetyPackId: ctx.draft.draftConfig.safetyPackId ?? null,
        changes: [{ field: 'packRules', live, working }],
        language,
      })
      .catch(() => null);
    if (result?.ok) return;
    const body = {
      errorCode: result && !result.ok ? result.errorCode : 'check_unavailable',
      message:
        result && !result.ok
          ? result.message
          : "Couldn't check this right now. Try again in a minute.",
      details: { field: 'packRules' },
    };
    throw body.errorCode === 'safety_conflict'
      ? new UnprocessableEntityException(body)
      : new ServiceUnavailableException(body);
  }

  private refuse(error: OwnerRuleRefused): never {
    throw new BadRequestException({
      errorCode: error.code,
      message: MESSAGES[error.code],
    });
  }
}

/** An added rule in plain words, for the rule check. */
export function plainRule(rule: AddedRule): string {
  if (rule.kind === 'never') return `Never ${rule.when}`;
  if (rule.kind === 'always')
    return `When ${rule.when}, always say: ${rule.say ?? ''}`;
  return `When ${rule.when}, hand over to a person (or give the team's contact details).`;
}
