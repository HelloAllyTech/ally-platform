import { Injectable } from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';
import { BotDraftController } from 'src/bot-draft/controller/bot-draft.controller';
import { CrisisSuiteService } from 'src/bot-draft/checkup/crisis-suite.service';
import { BotDraftService } from 'src/bot-draft/service/bot-draft.service';
import {
  ChatbotAudienceKind,
  ChatbotMemberRole,
} from 'src/chatbot/enum/chatbot.enum';
import { SafetyStateService } from 'src/chatbot/safety/safety-state.service';
import {
  SAFETY_TERMS_TEXT,
  SAFETY_TERMS_VERSION,
} from 'src/chatbot/safety/safety-terms';
import { ChatbotAccessService } from 'src/chatbot/service/chatbot-access.service';
import { ChatbotAudienceService } from 'src/chatbot/service/chatbot-audience.service';
import type { GoLiveActions } from 'src/copilot-core/relay/go-live-steps';

/**
 * The go-live steps the Copilot does with the person in the chat. Each one calls what the Safety
 * screen's own button calls (the terms, the safety test, Go live, who may chat), so the gate, the
 * roles and the results are the screen's: nothing about going live is decided here.
 *
 * The services are resolved when a step runs, so this module needs no new imports.
 */
@Injectable()
export class CopilotGoLiveService implements GoLiveActions {
  constructor(private readonly moduleRef: ModuleRef) {}

  private the<T>(type: new (...args: never[]) => T): T {
    return this.moduleRef.get(type, { strict: false });
  }

  terms(): { text: string } {
    return { text: SAFETY_TERMS_TEXT };
  }

  /** The owner's own tap on "I agree": owners only, the current terms, who and when. */
  async acceptTerms(chatbotId: string, userId: number): Promise<void> {
    await this.the(ChatbotAccessService).assert(
      chatbotId,
      ChatbotMemberRole.OWNER,
    );
    await this.the(SafetyStateService).acceptTerms(
      chatbotId,
      SAFETY_TERMS_VERSION,
      userId || null,
    );
  }

  /** The safety test in every language it replies in, as the screen's button runs it. */
  async runSafetyTest(
    chatbotId: string,
  ): Promise<
    { language: string; status: string; passed: number; total: number }[]
  > {
    const suite = this.the(CrisisSuiteService);
    const results = await suite.run(chatbotId);
    // The owner's own messages are asked too, as on the screen; they never gate.
    await suite.runOwn(chatbotId).catch(() => null);
    return results.map((r) => ({
      language: r.language,
      status: r.status,
      passed: r.passed,
      total: r.total,
    }));
  }

  /** Go live, as the screen's "Turn it on": invite only unless it is organisation-only. */
  async turnOn(chatbotId: string): Promise<{ link: string }> {
    const draft = await this.the(BotDraftService).findByChatbot(chatbotId);
    if (!draft) throw new Error('no_draft');
    const mode = (
      draft.draftConfig as { access?: { mode?: string } } | null | undefined
    )?.access?.mode;
    const published = await this.the(BotDraftController).publish(draft.id, {
      access: mode === 'organisation' ? 'organisation' : 'invite',
    });
    return { link: published.link };
  }

  /** People who may chat, by email or phone. Nothing is sent to them. */
  async addPeople(
    chatbotId: string,
    people: { kind: 'email' | 'phone'; value: string }[],
  ): Promise<{ added: number; skipped: number }> {
    await this.the(ChatbotAccessService).assert(
      chatbotId,
      ChatbotMemberRole.EDITOR,
    );
    return this.the(ChatbotAudienceService).add(
      chatbotId,
      people.map((p) => ({
        kind:
          p.kind === 'email'
            ? ChatbotAudienceKind.EMAIL
            : ChatbotAudienceKind.PHONE,
        value: p.value,
      })),
    );
  }
}
