import {
  BadRequestException,
  Inject,
  Injectable,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import { DataSource } from 'typeorm';
import { LoggerService } from 'src/logger/logger.service';
import { LlmCompletionService } from 'src/llm-agent/service/llm-completion.service';
import { LlmTask } from 'src/learn/enum/llm-task.enum';
import { PromptSharedService } from 'src/prompt/service/prompt-shared.service';
import { WHATSAPP_CAMPAIGN_DRAFT, renderPrompt } from 'src/prompt/contracts';
import {
  CREDITS_GATE,
  CreditsGate,
  creditsRequired,
} from 'src/bot-draft/working-copy/credits-gate';
import { assistantZone } from 'src/chatbot/agent-tools/list-tools';
import { MessageTemplatesService } from '../outbound/templates/message-templates.service';
import { dayIn } from '../outbound/zone-time';
import {
  CampaignAudience,
  CampaignVariable,
  CampaignView,
} from './campaign.types';
import {
  CampaignsService,
  cleanAudience,
  cleanVariables,
} from './campaigns.service';

export interface CampaignDraftResult {
  campaign: CampaignView;
  /** A body to submit as a new template, when none of the approved ones fits. */
  suggestedBody: string | null;
}

/** What the model may answer; every part is checked before it becomes a draft. */
interface DraftAnswer {
  name?: unknown;
  template?: { name?: unknown; language?: unknown } | null;
  details?: Record<string, unknown>;
  suggestedBody?: unknown;
  audience?: CampaignAudience;
}

/**
 * WA-C "Describe it": "remind everyone registered for Saturday's drive that it starts at 9 am"
 * becomes a draft campaign (a name, one of the assistant's approved Marketing templates with its
 * details, and an audience) for the owner to preview and approve. It only drafts: nothing is sent
 * without the owner's Send. The model's answer is checked in code: a template it names must be one
 * of the approved ones, and the audience may use only the tags and lists the assistant has.
 */
@Injectable()
export class CampaignDraftService {
  private readonly logger = LoggerService.getInstance(
    CampaignDraftService.name,
  );

  constructor(
    private readonly dataSource: DataSource,
    private readonly campaigns: CampaignsService,
    private readonly templates: MessageTemplatesService,
    @Optional() private readonly llm?: LlmCompletionService,
    @Optional() private readonly prompts?: PromptSharedService,
    @Optional() @Inject(CREDITS_GATE) private readonly credits?: CreditsGate,
  ) {}

  async describe(
    chatbotId: string,
    description: string,
    userId?: number,
  ): Promise<CampaignDraftResult> {
    const words = (description ?? '').trim();
    if (words.length < 5) {
      throw new BadRequestException({
        errorCode: 'description_required',
        message: 'Say what the campaign should tell people, and who to.',
      });
    }
    const [bot]: {
      name: string;
      settings: Record<string, unknown> | null;
      createdBy: number | null;
    }[] = await this.dataSource.query(
      `SELECT name, settings, created_by AS "createdBy" FROM chatbots WHERE id = $1`,
      [chatbotId],
    );
    if (
      this.credits &&
      !(await this.credits.creditsAvailable(bot?.createdBy ?? null))
    ) {
      throw creditsRequired({ reason: 'campaign_draft' });
    }
    if (!this.llm) {
      throw new ServiceUnavailableException({
        errorCode: 'drafting_unavailable',
        message:
          "Drafting isn't available right now. Build the campaign yourself.",
      });
    }

    const approved = (await this.templates.list(chatbotId)).filter(
      (t) => t.status === 'approved' && t.category === 'MARKETING',
    );
    const tags = await this.tagsOf(chatbotId);
    const lists = await this.listsOf(chatbotId);
    const zone = assistantZone(
      (bot?.settings ?? {}) as Parameters<typeof assistantZone>[0],
    );
    const template =
      (await this.prompts?.getPromptByCode(WHATSAPP_CAMPAIGN_DRAFT.code)) ?? '';
    const result = await this.llm.complete({
      taskId: 'whatsapp-campaign-draft',
      task: LlmTask.WHATSAPP_CAMPAIGN_DRAFT,
      promptCode: WHATSAPP_CAMPAIGN_DRAFT.code,
      system: renderPrompt(WHATSAPP_CAMPAIGN_DRAFT, template, {
        description: words.slice(0, 1000),
        templates:
          approved
            .map(
              (t) =>
                `- ${t.name} (${t.language}): ${t.content.body.slice(0, 600)}`,
            )
            .join('\n') || '(none approved yet)',
        tags: tags.join(', ') || '(none)',
        lists:
          lists
            .map(
              (l) =>
                `- ${l.key} ("${l.name}"): ${l.statuses.join(', ') || 'any'}`,
            )
            .join('\n') || '(none)',
        today: dayIn(zone, new Date()),
      }),
      prompt: 'Draft it now.',
      maxTokens: 900,
      jsonMode: true,
      timeoutMs: 30_000,
      usageMetadata: { chatbotId, purpose: 'whatsapp_campaign_draft' },
    });
    let answer: DraftAnswer;
    try {
      answer = JSON.parse(result.text || '{}') as DraftAnswer;
    } catch {
      this.logger.warn('[WA-C] campaign draft answer was not JSON');
      answer = {};
    }

    const chosen = approved.find(
      (t) =>
        t.name === answer.template?.name &&
        (!answer.template?.language || t.language === answer.template.language),
    );
    const audience = this.checkedAudience(answer.audience, tags, lists);
    const variables = chosen
      ? cleanVariables(answer.details as Record<string, CampaignVariable>)
      : {};
    const name =
      typeof answer.name === 'string' && answer.name.trim()
        ? answer.name.trim().slice(0, 120)
        : words.slice(0, 60);
    const campaign = await this.campaigns.create(
      chatbotId,
      {
        name,
        audience,
        template: chosen
          ? { name: chosen.name, language: chosen.language, id: chosen.id }
          : null,
        variables,
        draftedFrom: words,
      },
      userId,
    );
    return {
      campaign,
      suggestedBody:
        !chosen && typeof answer.suggestedBody === 'string'
          ? answer.suggestedBody.slice(0, 1024)
          : null,
    };
  }

  /** Only tags and lists the assistant has; anything else the model made up is dropped. */
  private checkedAudience(
    raw: CampaignAudience | undefined,
    tags: string[],
    lists: { key: string; statuses: string[] }[],
  ): CampaignAudience {
    const audience = cleanAudience(raw);
    delete audience.notReadFrom;
    const known = new Map(tags.map((t) => [t.toLowerCase(), t]));
    if (audience.tags) {
      const kept = audience.tags
        .map((t) => known.get(t.toLowerCase()))
        .filter((t): t is string => !!t);
      if (kept.length) audience.tags = kept;
      else delete audience.tags;
    }
    if (audience.listEntries) {
      const list = lists.find(
        (l) => l.key === audience.listEntries!.collectionKey,
      );
      if (!list) delete audience.listEntries;
      else if (audience.listEntries.statuses?.length && list.statuses.length) {
        const statuses = audience.listEntries.statuses.filter((s) =>
          list.statuses.includes(s),
        );
        if (statuses.length) audience.listEntries.statuses = statuses;
        else delete audience.listEntries.statuses;
      }
    }
    return audience;
  }

  private async tagsOf(chatbotId: string): Promise<string[]> {
    const rows: { tag: string }[] = await this.dataSource.query(
      `SELECT DISTINCT unnest(tags) AS tag FROM chatbot_contacts
        WHERE chatbot_id = $1 ORDER BY 1 LIMIT 100`,
      [chatbotId],
    );
    return rows.map((r) => r.tag);
  }

  private async listsOf(
    chatbotId: string,
  ): Promise<{ key: string; name: string; statuses: string[] }[]> {
    const rows: { key: string; name: string; statuses: string[] | null }[] =
      await this.dataSource.query(
        `SELECT l.key, l.name,
                (SELECT array_agg(DISTINCT r.data->>'status')
                   FROM collection_records r
                  WHERE r.collection_id = l.id AND r.deleted_at IS NULL
                    AND r.data->>'status' IS NOT NULL) AS statuses
           FROM collections l
          WHERE l.chatbot_id = $1 AND l.deleted_at IS NULL AND l.kind = 'list'
          ORDER BY l.name LIMIT 30`,
        [chatbotId],
      );
    return rows.map((r) => ({
      key: r.key,
      name: r.name,
      statuses: (r.statuses ?? []).slice(0, 20),
    }));
  }
}
