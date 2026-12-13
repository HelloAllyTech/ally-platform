import { BadRequestException, Injectable, Optional } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { LimitsService } from '../../billing/service/limits.service';
import { AiService } from '../../ai/service/ai.service';
import { ChatbotAccessService } from '../../chatbot/service/chatbot-access.service';
import { ChatbotMemberRole } from '../../chatbot/enum/chatbot.enum';
import { usageContext } from '../../billing/context/usage-context';
import { UsageChannel, UsageKind } from '../../billing/enum/billing.enum';
import { LoggerService } from '../../logger/logger.service';
import { realName } from '../name-placeholders';
import { BotDraftEntity } from '../entity/bot-draft.entity';
import { LearnedFact } from '../type/bot-draft.type';
import { TemplateRegistryService } from './template-registry.service';

/** At most this many facts are sent (newest last); a template asks at most a handful. */
export const SETUP_ANSWER_FACTS = 120;

/** Where a found answer came from, as the owner sees it ("Ghar-Ki-Roti.pdf", "Donate food"). */
export interface AnswerSource {
  title: string;
  url: string;
}

export interface FoundAnswer {
  key: string;
  /** yes_no: true / false; choices: the chosen choices; otherwise the text. */
  value: string | boolean | string[];
  sources: AnswerSource[];
}

/**
 * UX2 (Shehbaz, 27 Nov: "upload documents first, then ask only what's missing"): a template's
 * setup questions answered from what the draft has read, each with where it came from. Nothing is
 * saved: the owner checks, edits and fills the rest, then Set it up installs as before. Any failure
 * (ally-ai's builder off, a timeout, no credits) reads as "nothing found", so every question is
 * simply asked: never a dead end.
 */
@Injectable()
export class SetupAnswersService {
  private readonly logger = LoggerService.getInstance(SetupAnswersService.name);

  constructor(
    private readonly ai: AiService,
    private readonly access: ChatbotAccessService,
    private readonly registry: TemplateRegistryService,
    // FX2 M4: finding the answers is an owner-side setup run.
    @Optional() private readonly limits?: LimitsService,
  ) {}

  async answers(
    draft: BotDraftEntity,
    templateId: string,
  ): Promise<{ answers: FoundAnswer[]; read: number }> {
    if (!draft.chatbotId) throw new BadRequestException('Save it first.');
    const { chatbot } = await this.access.assert(
      draft.chatbotId,
      ChatbotMemberRole.OWNER,
    );
    const found = await this.registry.byId(templateId);
    if (!found) {
      throw new BadRequestException({
        errorCode: 'unknown_template',
        message: 'That template isn’t available.',
      });
    }
    const facts = factsOf(draft.learned?.facts ?? []);
    if (!facts.length || !found.template.setup.length) {
      return { answers: [], read: facts.length };
    }
    // FX2 M4: finding the answers calls the model: an owner-side setup run.
    await this.limits?.assertOwnerRun(
      chatbot.createdBy,
      `setup-answers:${draft.chatbotId}:${randomUUID()}`,
      'setup',
    );
    const byId = new Map(facts.map((f) => [f.id, f]));
    try {
      const out = await usageContext.with(
        {
          chatbotId: draft.chatbotId,
          draftId: draft.id,
          channel: UsageChannel.OWNER,
          runKind: UsageKind.SETUP,
        },
        () =>
          this.ai.setupAnswers({
            draft_id: draft.id,
            business: realName(draft.draftConfig.name, ''),
            questions: found.template.setup.map((q) => ({
              key: q.key,
              ask: q.ask,
              kind: q.kind,
              choices: q.choices ?? [],
            })),
            facts: facts.map((f) => ({
              id: f.id,
              text: f.correction?.text ?? f.text,
            })),
          }),
      );
      const kinds = new Map(found.template.setup.map((q) => [q.key, q.kind]));
      const answers: FoundAnswer[] = [];
      for (const item of out?.answers ?? []) {
        const kind = kinds.get(item.key);
        const sources = sourcesOf(item.fact_ids, byId);
        if (!kind || !sources.length) continue;
        // RX1 H8: "The handbook doesn't say…" is not an answer: the question is asked instead.
        if (typeof item.answer === 'string' && statesAbsence(item.answer))
          continue;
        const value =
          kind === 'yes_no'
            ? String(item.answer).toLowerCase() === 'yes'
            : kind === 'choices'
              ? (Array.isArray(item.answer) ? item.answer : [item.answer]).map(
                  String,
                )
              : String(item.answer);
        answers.push({ key: item.key, value, sources });
      }
      return { answers, read: facts.length };
    } catch (error) {
      this.logger.warn(
        `Setup answers for draft ${draft.id} not found: ${error instanceof Error ? error.name : 'error'}`,
      );
      return { answers: [], read: facts.length };
    }
  }
}

/**
 * RX1 H8: a model answer that only says the sources don't have it ("The handbook doesn't say who
 * to ask", "Not mentioned", "Unknown"). Offered as found, the owner typed into it (TE1 #18).
 */
const ABSENCE =
  /\b(?:do(?:es)?n[’']?t|do(?:es)? not|did not|didn[’']?t)\s+(?:say|mention|specify|state|give|list|include|cover)\b|\bnot\s+(?:mentioned|stated|specified|found)\b|\bno\s+(?:information|details?|mention|answer)\b|^\s*(?:unknown|n\/?a|none|not sure)\s*\.?\s*$/i;

export function statesAbsence(answer: string): boolean {
  return ABSENCE.test(answer.trim());
}

/** The facts worth answering from: read from a source (or typed), with text. */
export function factsOf(facts: LearnedFact[]): LearnedFact[] {
  return facts
    .filter((f) => (f.correction?.text ?? f.text).trim())
    .slice(-SETUP_ANSWER_FACTS);
}

/** The distinct places the cited facts came from. */
export function sourcesOf(
  ids: string[],
  byId: Map<string, LearnedFact>,
): AnswerSource[] {
  const seen = new Map<string, AnswerSource>();
  for (const id of ids) {
    const fact = byId.get(id);
    if (!fact) continue;
    const url = fact.byOwner ? '' : fact.sourceUrl;
    const title = fact.byOwner
      ? 'From you'
      : fact.sourceTitle?.trim() || url.replace(/^https?:\/\//, '');
    const key = `${title}|${url}`;
    if (!seen.has(key)) seen.set(key, { title, url });
  }
  return [...seen.values()];
}
