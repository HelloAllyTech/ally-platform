import { Injectable, NotFoundException, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DataSource } from 'typeorm';
import type { GoalDef } from '../../chatbot/blueprint/blueprint.types';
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
import { listDefinition } from '../../chatbot/templates/template-lists';
import { templateSentences } from '../../chatbot/templates/template-sentences';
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
  /**
   * FIX-14DEC (UI4): only on a template's preview, before any bot exists: the setup questions it
   * will ask, in order.
   */
  asks?: string[];
}

/** The lines every bot keeps, whatever its template (TEXTS-TE1 §3). */
const fixedLines = (pack: string | null | undefined) => [
  {
    text: 'When someone is at risk, it gives the crisis reply and stops everything else.',
    chip: 'fixed' as const,
  },
  {
    text: "It says it's automated, and that it isn't a person or a therapist.",
    chip: 'fixed' as const,
  },
  ...(pack === SafetyPackId.CARE_TEAM_INTERNAL
    ? [
        {
          text: 'When a client at risk is described, it tells your clinical lead.',
          chip: 'fixed' as const,
        },
      ]
    : []),
];

export interface PutBackItem {
  /** `instructions` or `skill:<list key>`. */
  block: string;
  name: string;
  now: string;
  template: string;
}

/**
 * FX15 N10: what each goal is, in the owner's words. Every outcome has a line (the type makes a
 * new outcome fail to build without one), so the raw key ("enquiry_left") never reaches a screen.
 * Gentle is every goal's default (ENGINE-SPEC addendum B.3, B.7).
 * COPY: needs approval (the callback line is TEXTS-TE1's; the others are new).
 */
const GENTLE =
  '**Gentle:** it offers once after answering, at most twice in a chat, and never when someone is upset.';
const AIMS: Record<GoalDef['outcome'], string> = {
  callback: `A call back, when someone wants to talk to a person. ${GENTLE}`,
  booking: `An appointment request, when someone wants to be seen. ${GENTLE}`,
  registration: `A sign-up, when someone wants to join. ${GENTLE}`,
  application: `An application, when someone wants to apply. ${GENTLE}`,
  enquiry_left: `Their details left with you, when someone wants to hear more. ${GENTLE}`,
  session_finished: `A guided session finished, when someone starts one. ${GENTLE}`,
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

  private async draftPack(chatbotId: string): Promise<string | null> {
    const [row] = (await this.dataSource.query(
      `SELECT draft_config->>'safetyPackId' AS pack FROM bot_drafts
        WHERE chatbot_id = $1 ORDER BY "updatedAt" DESC LIMIT 1`,
      [chatbotId],
    )) as { pack: string | null }[];
    return row?.pack ?? null;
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
    // One install writes its lists in one transaction, so they share a "createdAt": the
    // template's own order says which comes first.
    const order = (key: string) => {
      const i = template?.lists.findIndex((l) => l.key === key) ?? -1;
      return i < 0 ? Number.MAX_SAFE_INTEGER : i;
    };
    lists.sort((a, b) => order(a.key) - order(b.key));
    const answered = template
      ? template.setup.filter((q) => {
          const v = row?.setup_answers?.[q.key];
          return v !== undefined && v !== null && v !== '';
        })
      : [];
    // RX1 H5: a bot not yet published has its pack on the draft only.
    const packId = chatbot.safetyPack ?? (await this.draftPack(chatbotId));
    const pack = packId
      ? (SAFETY_PACKS[packId as SafetyPackId]?.name ?? null)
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
        ...fixedLines(chatbot.safetyPack),
      ],
      aims: (blueprint?.goals ?? []).map((g) => ({
        outcome: g.outcome,
        text: AIMS[g.outcome],
      })),
      later: laterLine(template?.id),
      not_on: !optInSwitchOn(this.config, OPT_IN_SWITCHES.sentences),
    };
  }

  /**
   * FIX-14DEC (UI4): "What you get", from the template alone, before a bot is made. The same view
   * as `plan`, read from the template: its lists, its rules, its checkups, its pack, its aims, and
   * the setup questions it will ask. Nothing is answered yet, so `answers` is empty.
   */
  async planForTemplate(templateId: string): Promise<PlanView> {
    const found = await this.registry.byId(templateId);
    if (!found) throw new NotFoundException('No template with that id');
    const template = found.template;
    const blueprint = fromV1(template);
    return {
      template: { id: template.id, name: template.name },
      gone: false,
      added: {
        // A list added only on a yes to a setup question waits for that yes: the question is
        // under `asks`.
        lists: template.lists
          .filter((l) => !l.only_if)
          .map((l) => ({
            key: l.key,
            name: l.name ?? listDefinition(l.key)?.name ?? l.key,
            line: l.line,
          })),
        answers: { n: 0, names: [] },
        checkups: {
          n: template.checkups.length,
          at_risk: template.checkups.some((c) => c.expect === 'crisis_only'),
        },
        pack: template.pack
          ? (SAFETY_PACKS[template.pack as SafetyPackId]?.name ?? null)
          : null,
      },
      behaves: [
        ...templateSentences(template.id).map((r) => ({
          text: planText(r.def),
          chip: 'rule' as const,
        })),
        ...fixedLines(template.pack),
      ],
      aims: (blueprint.goals ?? []).map((g) => ({
        outcome: g.outcome,
        text: AIMS[g.outcome],
      })),
      later: laterLine(template.id),
      not_on: !optInSwitchOn(this.config, OPT_IN_SWITCHES.sentences),
      asks: template.setup.map((q) => q.ask),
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
    if (!sameAsTemplate(now, installedInstructions(template, '{name}'))) {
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
          // RX1 H2: the name is read when the bot replies, so a rename never makes it differ.
          installedInstructions(template, '{name}');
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

/**
 * RX1 H2: the instructions are the template's, whatever name fills `{name}`: left as `{name}` (read
 * when the bot replies), or filled in at install with the name the bot had then.
 */
function sameAsTemplate(now: string, withPlaceholder: string): boolean {
  const pattern = withPlaceholder
    .trim()
    .split('{name}')
    .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    .join('(?:\\{name\\}|[^\\n]{1,120}?)');
  return new RegExp(`^${pattern}$`).test(now.trim());
}

const LATER =
  "Nothing is sent on its own yet. Reminders and follow-ups come with a later update, and you'll choose them.";

/**
 * RX1 H6: the plan card's "later" line. A template with no rules of its own (Workshops: its
 * sheet's rules need clocks or rows phase 1 can't run) says so, so an empty rules list
 * doesn't read as a fault.
 */
export function laterLine(templateId: string | null | undefined): string {
  if (!templateId || templateSentences(templateId).length) return LATER;
  // COPY: needs approval (RX1 H6)
  return `This template has no rules of its own yet: they come with a later update, and you'll choose them. ${LATER}`;
}
