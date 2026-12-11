import { Injectable, NotFoundException, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DataSource } from 'typeorm';
import { fromV1 } from '../../chatbot/blueprint/from-v1';
import { ChatbotMemberRole } from '../../chatbot/enum/chatbot.enum';
import { ListOwnerService } from '../../chatbot/lists/list-owner.service';
import { OPT_IN_SWITCHES, optInSwitchOn } from '../../chatbot/safety/switches';
import { SentencesService } from '../../chatbot/sentences/sentences.service';
import { planText } from '../../chatbot/sentences/words';
import { ChatbotAccessService } from '../../chatbot/service/chatbot-access.service';
import {
  installedInstructions,
  type UseCaseTemplate,
} from '../../chatbot/templates/templates';
import { realName } from '../name-placeholders';
import { SafetyPackId } from '../enum/bot-draft.enum';
import { SAFETY_PACKS } from '../safety-pack/safety-packs';
import { fieldVersion } from '../working-copy/staged-fields';
import { WorkingCopyService } from '../working-copy/working-copy.service';
import { TemplateRegistryService } from './template-registry.service';

/**
 * TE1 phase 1 step 5: "Here's what I'll do" and "Put back to the template". Both read the bot back
 * against the template it was made from (`fromV1` of the installed version), so what the owner is
 * told is what the bot has. Owner words are TEXTS-TE1 §3 and §8 (approved at Stop 5).
 */

export interface PlanView {
  template: { id: string; name: string } | null;
  /** Made from a template that isn't offered any more: nothing to put back. */
  gone: boolean;
  added: {
    lists: { key: string; name: string; line: string }[];
    answers: { n: number; names: string[] };
    checkups: { n: number; at_risk: boolean };
    pack: string | null;
  };
  behaves: { text: string; chip: 'rule' | 'fixed' }[];
  aims: { outcome: string; text: string }[];
  later: string;
  /** Rules and goals are saved but not used until Ally turns them on. */
  not_on: boolean;
}

export interface PutBackItem {
  /** `instructions` or `skill:<list key>`. */
  block: string;
  name: string;
  now: string;
  template: string;
}

const AIMS: Record<string, string> = {
  callback:
    'A call back, when someone wants to talk to a person. **Gentle:** it offers once after answering, at most twice in a chat, and never when someone is upset.',
};

const ABILITY_WORDS = (a: { find: string; create: string; update: string }) =>
  [
    a.find === 'do_it' ? 'looks up' : null,
    a.create === 'do_it' ? 'adds' : null,
    a.update === 'do_it' ? 'changes' : null,
  ]
    .filter(Boolean)
    .join(', ') || 'never used in chats';

@Injectable()
export class PlanService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly access: ChatbotAccessService,
    private readonly registry: TemplateRegistryService,
    private readonly sentences: SentencesService,
    private readonly lists: ListOwnerService,
    private readonly workingCopy: WorkingCopyService,
    @Optional() private readonly config?: ConfigService,
  ) {}

  private async origin(chatbotId: string): Promise<{
    row: {
      template_id: string;
      template_version: number | null;
      setup_answers: Record<string, unknown>;
    } | null;
    template: UseCaseTemplate | null;
  }> {
    const [row] = (await this.dataSource.query(
      `SELECT template_id, template_version, setup_answers FROM chatbot_template_installs
        WHERE chatbot_id = $1 ORDER BY installed_at ASC LIMIT 1`,
      [chatbotId],
    )) as {
      template_id: string;
      template_version: number | null;
      setup_answers: Record<string, unknown>;
    }[];
    if (!row) return { row: null, template: null };
    const found = await this.registry.byId(row.template_id);
    return { row, template: found?.template ?? null };
  }

  async plan(chatbotId: string): Promise<PlanView> {
    const { chatbot } = await this.access.assert(
      chatbotId,
      ChatbotMemberRole.VIEWER,
    );
    const { row, template } = await this.origin(chatbotId);
    const lists = (await this.dataSource.query(
      `SELECT key, name, settings FROM collections
        WHERE chatbot_id = $1 AND deleted_at IS NULL AND kind = 'list'
          AND settings->'from'->>'template' IS NOT NULL
        ORDER BY "createdAt"`,
      [chatbotId],
    )) as { key: string; name: string; settings: Record<string, unknown> }[];
    const answered = template
      ? template.setup.filter((q) => {
          const v = row?.setup_answers?.[q.key];
          return v !== undefined && v !== null && v !== '';
        })
      : [];
    const pack = chatbot.safetyPack
      ? (SAFETY_PACKS[chatbot.safetyPack as SafetyPackId]?.name ?? null)
      : null;
    const rules = await this.sentences.list(chatbotId);
    const blueprint = template ? fromV1(template) : null;
    return {
      template: template ? { id: template.id, name: template.name } : null,
      gone: !!row && !template,
      added: {
        lists: lists
          .filter(
            (l) =>
              (l.settings.from as { template?: string })?.template ===
              row?.template_id,
          )
          .map((l) => ({
            key: l.key,
            name: l.name,
            line:
              String(l.settings.instruction ?? '') ||
              template?.lists.find((t) => t.key === l.key)?.line ||
              '',
          })),
        answers: { n: answered.length, names: answered.map((q) => q.ask) },
        checkups: {
          n: template?.checkups.length ?? 0,
          at_risk: !!template?.checkups.some((c) => c.expect === 'crisis_only'),
        },
        pack,
      },
      behaves: [
        ...rules
          .filter((r) => r.on)
          .map((r) => ({ text: planText(r.def), chip: 'rule' as const })),
        {
          text: 'When someone is at risk, it gives the crisis reply and stops everything else.',
          chip: 'fixed',
        },
        {
          text: "It says it's automated, and that it isn't a person or a therapist.",
          chip: 'fixed',
        },
        ...(chatbot.safetyPack === SafetyPackId.CARE_TEAM_INTERNAL
          ? [
              {
                text: 'When a client at risk is described, it tells your clinical lead.',
                chip: 'fixed' as const,
              },
            ]
          : []),
      ],
      aims: (blueprint?.goals ?? []).map((g) => ({
        outcome: g.outcome,
        text: AIMS[g.outcome] ?? g.outcome,
      })),
      later:
        "Nothing is sent on its own yet. Reminders and follow-ups come with a later update, and you'll choose them.",
      not_on: !optInSwitchOn(this.config, OPT_IN_SWITCHES.sentences),
    };
  }

  /** What differs from the template, block by block. The owner's setup answers are never offered. */
  async putBackOptions(
    chatbotId: string,
  ): Promise<{ gone: boolean; items: PutBackItem[] }> {
    const ctx = await this.workingCopy.forChatbot(
      chatbotId,
      ChatbotMemberRole.EDITOR,
    );
    const { row, template } = await this.origin(chatbotId);
    if (!template) return { gone: !!row, items: [] };
    const items: PutBackItem[] = [];
    const now = String(ctx.draft.draftConfig.instructions ?? '').trim();
    const fromTemplate = installedInstructions(
      template,
      realName(ctx.draft.draftConfig.name, 'the organisation'),
    );
    if (now !== fromTemplate.trim()) {
      items.push({
        block: 'instructions',
        name: 'Your instructions',
        now,
        template: fromTemplate,
      });
    }
    const lists = (await this.dataSource.query(
      `SELECT key, name, settings FROM collections
        WHERE chatbot_id = $1 AND deleted_at IS NULL AND kind = 'list'`,
      [chatbotId],
    )) as { key: string; name: string; settings: Record<string, unknown> }[];
    for (const use of template.lists) {
      const list = lists.find((l) => l.key === use.key);
      if (!list) continue;
      const line = String(list.settings.instruction ?? '');
      const abilities = this.lists.abilitiesOf(ctx.chatbot.settings, use.key);
      const nowText = `${ABILITY_WORDS(abilities)}. ${line}`.trim();
      const tplText = `${ABILITY_WORDS(use)}. ${use.line}`.trim();
      if (nowText !== tplText) {
        items.push({
          block: `skill:${use.key}`,
          name: list.name,
          now: nowText,
          template: tplText,
        });
      }
    }
    return { gone: false, items };
  }

  /**
   * Puts back the chosen blocks exactly as the template has them. Instructions go through the
   * working copy (on a live bot they wait for Publish changes); a list's line and abilities are
   * saved as the Lists section saves them. Returns what was put back, and the values it replaced
   * for Undo (`values`, passed back to restore them).
   */
  async putBack(
    chatbotId: string,
    blocks: string[],
    values?: Record<
      string,
      {
        line?: string;
        abilities?: Record<string, string>;
        instructions?: string;
      }
    >,
  ): Promise<{ done: string[]; live: boolean; undo: Record<string, unknown> }> {
    const ctx = await this.workingCopy.forChatbot(
      chatbotId,
      ChatbotMemberRole.EDITOR,
    );
    const { template } = await this.origin(chatbotId);
    if (!template) throw new NotFoundException('putback.gone');
    const done: string[] = [];
    const undo: Record<string, unknown> = {};
    for (const block of blocks) {
      if (block === 'instructions') {
        const current = ctx.draft.draftConfig.instructions ?? '';
        const next =
          values?.[block]?.instructions ??
          installedInstructions(
            template,
            realName(ctx.draft.draftConfig.name, 'the organisation'),
          );
        await this.workingCopy.editField(
          ctx,
          'instructions',
          next,
          fieldVersion(current),
        );
        undo[block] = { instructions: current };
        done.push('Your instructions');
        continue;
      }
      const key = /^skill:([a-z0-9_]+)$/.exec(block)?.[1];
      const use = key && template.lists.find((l) => l.key === key);
      if (!key || !use) continue;
      const [list] = (await this.dataSource.query(
        `SELECT name, settings FROM collections
          WHERE chatbot_id = $1 AND key = $2 AND deleted_at IS NULL AND kind = 'list'`,
        [chatbotId, key],
      )) as { name: string; settings: Record<string, unknown> }[];
      if (!list) continue;
      undo[block] = {
        line: String(list.settings.instruction ?? ''),
        abilities: this.lists.abilitiesOf(ctx.chatbot.settings, key),
      };
      const restore = values?.[block];
      const abilities = (restore?.abilities ?? {
        find: use.find,
        create: use.create,
        update: use.update,
      }) as never;
      await this.lists.setAbilities(
        chatbotId,
        key,
        abilities,
        restore?.line ?? use.line,
      );
      done.push(list.name);
    }
    return { done, live: ctx.live, undo };
  }
}
