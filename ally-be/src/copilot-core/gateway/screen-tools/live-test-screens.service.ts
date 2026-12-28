import { ForbiddenException, Injectable, Optional } from '@nestjs/common';
import { FeatureToggleKey } from 'src/authorization/constants/admin-feature-toggle.constants';
import { PERMISSIONS } from 'src/authorization/constants/permissions.constants';
import { FeatureToggleService } from 'src/authorization/service/feature-toggle.service';
import { PermissionsService } from 'src/authorization/service/permissions.service';
import { CheckupCasesService } from 'src/bot-draft/checkup/checkup-cases.service';
import { CheckupService } from 'src/bot-draft/checkup/checkup.service';
import { DraftCheckupService } from 'src/bot-draft/checkup/draft-checkup.service';
import { KnowledgeTesterService } from 'src/chatbot/knowledge/knowledge-tester.service';
import { ChatbotMemberRole } from 'src/chatbot/enum/chatbot.enum';
import { ChatbotAccessService } from 'src/chatbot/service/chatbot-access.service';
import { ChatbotService } from 'src/chatbot/service/chatbot.service';
import type {
  CopilotCheckupCase,
  CopilotCheckupDeps,
  CopilotCheckupResult,
  CopilotTestDeps,
} from '../copilot-deps';

/**
 * AF2 step 4: Try it and the Checkup for the Copilot, through their own services. The gateway
 * has made the run's user the request's user, so each service's own access check, daily limit
 * and credit check run as on the screen; the routes' switch and permission are checked here.
 * Try it sends nothing and saves nothing (`ChatbotService.test`).
 */
@Injectable()
export class CopilotLiveTestScreens {
  constructor(
    @Optional() private readonly access?: ChatbotAccessService,
    @Optional() private readonly chatbots?: ChatbotService,
    @Optional() private readonly tester?: KnowledgeTesterService,
    @Optional() private readonly checkupService?: CheckupService,
    @Optional() private readonly cases?: CheckupCasesService,
    @Optional() private readonly drafts?: DraftCheckupService,
    @Optional() private readonly toggles?: FeatureToggleService,
    @Optional() private readonly permissions?: PermissionsService,
  ) {}

  /** The routes' gates: a member with this role, the bot switch and its permission. */
  private async gate(
    chatbotId: string,
    userId: number,
    role: ChatbotMemberRole,
    permission: string,
  ) {
    await this.access!.assert(chatbotId, role, userId);
    const [keys, held] = await Promise.all([
      this.toggles!.getEnabledKeys(userId),
      this.permissions!.getUserPermissions(userId),
    ]);
    if (
      !keys.includes(FeatureToggleKey.WHATSAPP_BOT) ||
      !held.includes(permission)
    )
      throw new ForbiddenException('This screen is not open to you.');
  }

  private ready(): boolean {
    return !!(this.access && this.toggles && this.permissions);
  }

  tests(): CopilotTestDeps | null {
    const { chatbots, tester } = this;
    if (!this.ready() || !chatbots || !tester) return null;
    return {
      chat: async (chatbotId, userId, message, history) => {
        // Try it is editors' (it spends the creator's credits); the route asks VIEW_WHATSAPP_BOT.
        await this.gate(
          chatbotId,
          userId,
          ChatbotMemberRole.EDITOR,
          PERMISSIONS.VIEW_WHATSAPP_BOT,
        );
        const r = await chatbots.test(chatbotId, {
          message,
          ...(history?.length ? { history } : {}),
        } as never);
        return {
          reply: r.reply,
          handledBy: String(r.handledBy),
          language: r.language,
          crisis: String(r.handledBy) === 'crisis',
          wouldAlert: r.wouldAlert,
          citations: r.citations.length,
          declined: !!r.declineKind,
        };
      },
      book: async (chatbotId, userId, question) => {
        await this.gate(
          chatbotId,
          userId,
          ChatbotMemberRole.VIEWER,
          PERMISSIONS.VIEW_WHATSAPP_BOT,
        );
        const r = await tester.test(chatbotId, question);
        return {
          decision: String(r.decision),
          reason: String(r.reason),
          passages: r.hits.slice(0, 5).map((h) => ({
            title: h.chapterTitle
              ? `${h.documentTitle} · ${h.chapterTitle}`
              : h.documentTitle,
            score: h.similarity,
            cited: h.cited,
          })),
        };
      },
    };
  }

  checkup(): CopilotCheckupDeps | null {
    const { checkupService: runs, cases, drafts } = this;
    if (!this.ready() || !runs || !cases || !drafts) return null;
    const read = (chatbotId: string, userId: number) =>
      this.gate(
        chatbotId,
        userId,
        ChatbotMemberRole.VIEWER,
        PERMISSIONS.VIEW_WHATSAPP_BOT,
      );
    const edit = (chatbotId: string, userId: number) =>
      this.gate(
        chatbotId,
        userId,
        ChatbotMemberRole.EDITOR,
        PERMISSIONS.EDIT_WHATSAPP_BOT,
      );
    const caseOf = (v: {
      id: string;
      question: string;
      outcome: string | null;
      facts: string[];
      mustNot: string[];
      language: string | null;
      active: boolean;
      safety: boolean;
      version: string;
      history: { result: string }[];
    }): CopilotCheckupCase => ({
      id: v.id,
      question: v.question,
      outcome: v.outcome,
      facts: v.facts,
      mustNot: v.mustNot,
      language: v.language,
      active: v.active,
      safety: v.safety,
      version: v.version,
      last: v.history[0]?.result ?? null,
    });
    const resultOf = (r: {
      question: string;
      verdict: string;
      reasons: string[];
      reply: string;
      safety: boolean;
    }): CopilotCheckupResult => ({
      question: r.question,
      verdict: r.verdict,
      reasons: r.reasons,
      reply: r.reply,
      safety: r.safety,
    });
    return {
      cases: async (chatbotId, userId) => {
        await read(chatbotId, userId);
        return (await cases.list(chatbotId)).cases.map((c) =>
          caseOf(c as never),
        );
      },
      create: async (chatbotId, userId, input) => {
        await edit(chatbotId, userId);
        return caseOf((await cases.create(chatbotId, input as never)) as never);
      },
      edit: async (chatbotId, userId, caseId, change) => {
        await edit(chatbotId, userId);
        await cases.edit(chatbotId, caseId, change as never);
      },
      remove: async (chatbotId, userId, caseId, version) => {
        await edit(chatbotId, userId);
        await cases.remove(chatbotId, caseId, version);
      },
      restore: async (chatbotId, userId, caseId) => {
        await edit(chatbotId, userId);
        await cases.restore(chatbotId, caseId);
      },
      answer: async (chatbotId, userId, caseId, text) => {
        await edit(chatbotId, userId);
        await drafts.answerGap(chatbotId, caseId, text);
      },
      notOffered: async (chatbotId, userId, caseId) => {
        await edit(chatbotId, userId);
        await drafts.notOffered(chatbotId, caseId);
      },
      keep: async (chatbotId, userId, questions) => {
        await edit(chatbotId, userId);
        await drafts.keepSuggestions(chatbotId, questions);
      },
      suggest: async (chatbotId, userId) => {
        await edit(chatbotId, userId);
        const { suggestions } = await drafts.suggest(chatbotId);
        return suggestions.map((s) => ({
          question: s.question,
          facts: s.facts,
        }));
      },
      tryOne: async (chatbotId, userId, caseId) => {
        await edit(chatbotId, userId);
        const { result } = await cases.tryOne(chatbotId, caseId);
        return result ? resultOf(result as never) : null;
      },
      start: async (chatbotId, userId, only) => {
        await edit(chatbotId, userId);
        // A builder's run: one attempt, the bot's own questions (never an eval suite).
        const run = await runs.start(chatbotId, {
          trigger: 'manual',
          suite: null,
          only,
        } as never);
        return { id: run.id };
      },
      run: async (chatbotId, userId, runId) => {
        await read(chatbotId, userId);
        const view = (await runs.getRun(chatbotId, runId)) as unknown as {
          run: { id: string; status: string; total: number; done: number };
          results: Parameters<typeof resultOf>[0][];
        };
        return {
          id: view.run.id,
          status: view.run.status,
          total: view.run.total,
          done: view.run.done,
          results: view.results.map(resultOf),
        };
      },
    };
  }
}
