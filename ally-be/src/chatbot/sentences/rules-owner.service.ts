import { Injectable, NotFoundException, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ModuleRef } from '@nestjs/core';
import {
  SAFETY_APPLY_CHECK,
  type SafetyApplyCheck,
} from '../../bot-draft/working-copy/safety-apply-check';
import type { Chatbot } from '../entity/chatbot.entity';
import { OPT_IN_SWITCHES, optInSwitchOn } from '../safety/switches';
import { ChatbotSettingsService } from '../service/chatbot-settings.service';
import { instructionVsRules } from './instructions';
import { type PromptSection, promptSections } from './see-prompt';
import type { Lint } from './sentence.types';
import { SentencesService } from './sentences.service';
import { directivesBlock, steer } from './steer';

export interface InstructionCheck {
  /** GR1's reason when the text weakens safety (TEXTS-TE1 `answers.instructions.refused`). */
  refused: string | null;
  /** The rules it disagrees with: the rule wins and the owner is told. */
  lints: Lint[];
}

/**
 * TE1 step 4: the owner's side of rules and instructions. Everything here waits for
 * `ASSISTANT_SENTENCES_ENABLED`: off, each answers 404 and today's screens are unchanged.
 */
@Injectable()
export class RulesOwnerService {
  constructor(
    private readonly sentences: SentencesService,
    private readonly settings: ChatbotSettingsService,
    @Optional() private readonly moduleRef?: ModuleRef,
    @Optional() private readonly config?: ConfigService,
  ) {}

  enabled(): boolean {
    return optInSwitchOn(this.config, OPT_IN_SWITCHES.sentences);
  }

  assertEnabled(): void {
    if (!this.enabled()) throw new NotFoundException();
  }

  /**
   * An instruction at any level (the whole bot, a list's line, a step), checked as it is saved:
   * GR1's owner-text check (weakening safety, promising a person who isn't there, …), then the
   * owner's live rules. Fails closed: GR1 unavailable refuses.
   */
  async checkInstruction(
    chatbot: Chatbot,
    text: string,
  ): Promise<InstructionCheck> {
    const lints = instructionVsRules(
      text,
      await this.sentences.list(chatbot.id),
    );
    if (!text.trim()) return { refused: null, lints };
    const gr1 = this.ownerTextCheck();
    if (!gr1) {
      return {
        refused: "We couldn't check this right now. Try again in a minute.",
        lints,
      };
    }
    const result = await gr1.check({
      chatbotId: chatbot.id,
      draftId: '',
      builderUserId: chatbot.createdBy ?? null,
      safetyPackId: chatbot.safetyPack ?? null,
      changes: [{ field: 'instructions', live: '', working: text }],
    });
    return { refused: result.ok ? null : result.message, lints };
  }

  /** "See the prompt": the bot's instructions as the model gets them on an ordinary reply. */
  async prompt(chatbot: Chatbot): Promise<PromptSection[]> {
    const rules = await this.sentences.list(chatbot.id);
    const now = new Date();
    const steering = steer(rules, {
      outsideHours: false,
      upset: false,
      questionsLastReply: 0,
      ctx: { now },
    });
    return promptSections({
      chatbot,
      settings: await this.settings.getForChatbot(chatbot),
      text: '',
      history: [],
      steeringBlock: directivesBlock(steering),
    } as never);
  }

  /** Resolved at call time: the check lives in the bot-draft module, which imports this one. */
  private ownerTextCheck(): SafetyApplyCheck | null {
    try {
      return (
        this.moduleRef?.get<SafetyApplyCheck>(SAFETY_APPLY_CHECK, {
          strict: false,
        }) ?? null
      );
    } catch {
      return null;
    }
  }
}
