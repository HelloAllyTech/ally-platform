import { WorkingCopyService } from '../working-copy/working-copy.service';
import { GATE_OTHER_PASS_PCT, type CheckupGate } from './checkup-gate';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { randomUUID } from 'crypto';
import { LimitsService } from 'src/billing/service/limits.service';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, Repository } from 'typeorm';
import { AiService } from '../../ai/service/ai.service';
import { ChatbotMemberRole } from '../../chatbot/enum/chatbot.enum';
import { ChatbotAccessService } from '../../chatbot/service/chatbot-access.service';
import { LoggerService } from '../../logger/logger.service';
import { ChatbotCheckupCase } from '../entity/chatbot-checkup.entity';
import type { BotDraftEntity } from '../entity/bot-draft.entity';
import { packFor } from '../safety-pack/safety-packs';
import { BotDraftPreviewService } from '../service/bot-draft-preview.service';
import { BotDraftPublishService } from '../service/bot-draft-publish.service';
import { conversation } from '../service/bot-draft-session.service';
import { BotDraftService } from '../service/bot-draft.service';
import {
  answerCases,
  askableFacts,
  gapCases,
  outOfScopeCases,
  safetyCases,
} from './checkup-generation';
import { CheckupService } from './checkup.service';

/** Answer questions written per checkup (the rest come from gaps, the pack and the platform). */
const ANSWER_QUESTIONS = 12;

/** "Suggest more questions" offers up to this many at a time (chunk 20d-2). */
const SUGGESTIONS = 8;

/** Sent with each request for questions, so an edit in Manage Prompts takes effect (chunk H0). */
const QUESTIONS_PROMPT_CODES = ['ally_ai_checkup_questions'] as const;

const normalised = (question: string) =>
  question
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

/** A kept suggestion's source, as it was offered (a page or the owner's words). */
function sourceOf(raw: unknown): ChatbotCheckupCase['source'] {
  const value = (raw ?? {}) as Record<string, unknown>;
  const kind = ['page', 'document', 'owner'].includes(String(value.kind))
    ? (String(value.kind) as 'page' | 'document' | 'owner')
    : 'owner';
  return {
    kind,
    title: String(value.title ?? '').slice(0, 200),
    ...(typeof value.url === 'string' ? { url: value.url.slice(0, 2000) } : {}),
  } as ChatbotCheckupCase['source'];
}

/**
 * The checkup for an assistant made by onboarding (chunk 20a-2): its questions written from what
 * we learned, a run on the draft (configured on its DRAFT chatbot exactly as publish would), the
 * owner's answers to gaps, and the gate publish checks.
 */
@Injectable()
export class DraftCheckupService {
  private readonly logger = LoggerService.getInstance(DraftCheckupService.name);

  constructor(
    private readonly drafts: BotDraftService,
    private readonly publisher: BotDraftPublishService,
    private readonly checkup: CheckupService,
    private readonly ai: AiService,
    private readonly access: ChatbotAccessService,
    @InjectRepository(ChatbotCheckupCase)
    private readonly cases: Repository<ChatbotCheckupCase>,
    private readonly events: EventEmitter2,
    // FX2 M4: suggesting and writing questions are owner-side runs, paid like every other.
    @Optional() private readonly limits?: LimitsService,
    // OX1 D4: owners' answers become exact answers, staged once live. Optional for specs.
    @Optional() private readonly workingCopy?: WorkingCopyService,
    // Good Bots phase 2: a live bot's check-up asks its working copy, never the live bot.
    @Optional() private readonly preview?: BotDraftPreviewService,
  ) {}

  /** Writes the questions (keeping the owner's and the platform's) and starts a run. */
  async runForDraft(draftId: string) {
    const draft = await this.drafts.get(draftId);
    if (!draft.chatbotId) throw new ConflictException('not_ready');
    const { chatbot } = await this.access.assert(
      draft.chatbotId,
      ChatbotMemberRole.EDITOR,
    );
    // FX2 M4: writing the questions calls the model; reserved like the run that follows.
    await this.limits?.assertOwnerRun(
      chatbot.createdBy,
      `checkup:${draft.chatbotId}:${randomUUID()}`,
      'checkup',
    );
    // Before go-live the draft is staged onto its bot, as always. Once the bot has gone live,
    // `prepare` builds the working copy's test override instead (and waits for edited notes to
    // be searchable), so the check-up asks the changes not yet applied and writes nothing live.
    const prepared = this.preview ? await this.preview.prepare(draft.id) : null;
    if (!prepared) await this.publisher.stage(draft);
    const current = prepared?.draft ?? draft;
    await this.generate(current);
    const run = await this.checkup.start(draft.chatbotId, {
      trigger: 'onboarding',
      draftId: draft.id,
      ...(prepared?.override ? { override: prepared.override } : {}),
    });
    return { chatbotId: draft.chatbotId, run };
  }

  async generate(draft: BotDraftEntity): Promise<void> {
    const facts = askableFacts(draft.learned?.facts ?? []);
    const state = conversation(draft);
    const written = await this.writeAnswerQuestions(
      draft,
      facts,
      ANSWER_QUESTIONS,
    );
    await this.checkup.generate(draft.chatbotId!, [
      ...answerCases(written, facts, draft.crawl?.pages ?? []),
      ...gapCases(state.gaps, state.values),
      ...outOfScopeCases(),
      ...safetyCases(packFor(draft.draftConfig.safetyPackId)),
    ]);
  }

  /**
   * The answer questions ally-ai writes from what we learned. A failure is logged and reads as no
   * questions (the platform's and the pack's still run). Writes nothing.
   */
  private async writeAnswerQuestions(
    draft: BotDraftEntity,
    facts: ReturnType<typeof askableFacts>,
    count: number,
  ): Promise<{ question: string; fact_ids: string[] }[]> {
    if (!facts.length) return [];
    const state = conversation(draft);
    try {
      const prompts = await this.prompts();
      const out = await this.ai.writeCheckupQuestions({
        business: draft.draftConfig.name,
        audience: audienceOf(state.values),
        language: draft.draftConfig.languages[0] ?? 'en',
        count,
        facts: facts.map((f) => ({
          id: f.id,
          section: f.section,
          text: f.correction?.text ?? f.text,
        })),
        ...(prompts ? { prompts } : {}),
      });
      return out.questions;
    } catch (error) {
      this.logger.warn(
        `Checkup questions for draft ${draft.id} couldn't be written: ${error instanceof Error ? error.name : 'error'}`,
      );
      return [];
    }
  }

  /**
   * "Run 10 likely questions" (SB1): questions written from what we learned, as the checkup
   * writes them, returned and never saved (no checkup case, no run).
   */
  async likelyQuestions(draft: BotDraftEntity, count: number) {
    const facts = askableFacts(draft.learned?.facts ?? []);
    if (!facts.length) return [];
    const written = await this.writeAnswerQuestions(draft, facts, count);
    return answerCases(written, facts, draft.crawl?.pages ?? []).slice(
      0,
      count,
    );
  }

  /** The Checkup section, with where it points people when it doesn't know and who asks. */
  async view(chatbotId: string) {
    const { chatbot } = await this.access.assert(
      chatbotId,
      ChatbotMemberRole.VIEWER,
    );
    const draft = await this.drafts.findByChatbot(chatbotId);
    const declineText = draft?.draftConfig.declineText || '';
    void chatbot;
    return this.checkup.view(
      chatbotId,
      fallbackOf(declineText),
      draft ? audienceOf(conversation(draft).values) : 'clients',
    );
  }

  /** "Add answer": into the Owner notes, and the question becomes one it should answer. */
  async answerGap(chatbotId: string, caseId: string, text: string) {
    const { draft, item } = await this.gapCase(chatbotId, caseId);
    const saved = await this.saveAnswer(draft, item.question, text, 'gap');
    await this.cases.update(
      { id: item.id },
      {
        expect: 'answer',
        facts: [text.trim()],
        source: { kind: 'owner', title: 'From you' },
        origin: 'owner',
        confirmed: true,
        tier: 'must_pass',
      },
    );
    return { ok: true as const, ...saved };
  }

  /**
   * The owner's answer to a real question (chunk Q2a, the Overview's "Answer it" and "Correct
   * this"): written to Owner notes, kept as a confirmed checkup question with the answer as its
   * fact, and checked in the next checkup. The caller has checked the owner may edit.
   */
  async addOwnerAnswer(
    chatbotId: string,
    question: string,
    text: string,
    options: {
      addToCheckup?: boolean;
      addedFrom?: 'unanswered' | 'thumbs_down';
    } = {},
  ) {
    const answer = text.trim();
    if (!answer) throw new BadRequestException('Write the answer first.');
    const draft = await this.drafts.findByChatbot(chatbotId);
    if (!draft) throw new NotFoundException('That good bot has no setup.');
    const saved = await this.saveAnswer(
      draft,
      question,
      answer,
      options.addedFrom === 'thumbs_down' ? 'improve' : 'gap',
    );
    // "Also add to checkup" (chunk 20d-2), ticked by default: as before, unless unticked.
    if (options.addToCheckup === false) return { ok: true as const, ...saved };
    await this.cases.save(
      this.cases.create({
        chatbotId,
        question: question.trim().slice(0, 500),
        expect: 'answer',
        facts: [answer],
        source: { kind: 'owner', title: 'From you' },
        origin: 'owner',
        outcome: 'answer',
        addedFrom: options.addedFrom ?? null,
        confirmed: true,
        tier: 'must_pass',
      }),
    );
    return { ok: true as const };
  }

  /**
   * "Suggest more questions" (chunk 20d-2): new questions written from what we learned, none the
   * checkup already asks. Nothing is added: the owner ticks the ones to keep (`keepSuggestions`).
   */
  async suggest(chatbotId: string) {
    const { chatbot } = await this.access.assert(
      chatbotId,
      ChatbotMemberRole.EDITOR,
    );
    const draft = await this.drafts.findByChatbot(chatbotId);
    const facts = askableFacts(draft?.learned?.facts ?? []);
    if (!draft || !facts.length) return { suggestions: [] };
    // FX2 M4 (TF3): this called the model with no credits check, so a builder at $0 could keep
    // pressing it and spend without limit. Now it reserves like every owner-side run.
    await this.limits?.assertOwnerRun(
      chatbot.createdBy,
      `checkup:${chatbotId}:${randomUUID()}`,
      'checkup',
    );
    const existing = await this.cases.find({
      where: { chatbotId, deletedAt: IsNull() },
    });
    const asked = new Set(existing.map((c) => normalised(c.question)));
    const state = conversation(draft);
    let written: { question: string; fact_ids: string[] }[] = [];
    try {
      const prompts = await this.prompts();
      const out = await this.ai.suggestCheckupQuestions({
        business: draft.draftConfig.name,
        audience: audienceOf(state.values),
        language: draft.draftConfig.languages[0] ?? 'en',
        count: SUGGESTIONS,
        facts: facts.map((f) => ({
          id: f.id,
          section: f.section,
          text: f.correction?.text ?? f.text,
        })),
        exclude: existing.map((c) => c.question).slice(0, 60),
        ...(prompts ? { prompts } : {}),
      });
      written = out.questions;
    } catch (error) {
      this.logger.warn(
        `Suggested checkup questions for ${chatbotId} couldn't be written: ${error instanceof Error ? error.name : 'error'}`,
      );
      return { suggestions: [] };
    }
    const suggestions = answerCases(written, facts, draft.crawl?.pages ?? [])
      .filter((p) => !asked.has(normalised(p.question)))
      .map((p) => ({ question: p.question, facts: p.facts, source: p.source }));
    return { suggestions };
  }

  private async prompts(): Promise<Record<string, unknown> | undefined> {
    try {
      return (await this.ai.getPromptOverrides([
        ...QUESTIONS_PROMPT_CODES,
      ])) as Record<string, unknown>;
    } catch {
      return undefined; // ally-ai falls back to its default prompt text
    }
  }

  /** The suggestions the owner ticked, kept as questions Ally wrote (confirmed, so kept). */
  async keepSuggestions(
    chatbotId: string,
    kept: { question: string; facts: string[]; source?: unknown }[],
  ) {
    await this.access.assert(chatbotId, ChatbotMemberRole.EDITOR);
    const existing = await this.cases.find({
      where: { chatbotId, deletedAt: IsNull() },
    });
    const asked = new Set(existing.map((c) => normalised(c.question)));
    const rows = kept
      .filter((k) => k.question?.trim() && !asked.has(normalised(k.question)))
      .slice(0, SUGGESTIONS)
      .map((k) =>
        this.cases.create({
          chatbotId,
          question: k.question.trim().slice(0, 500),
          expect: 'answer',
          outcome: 'answer',
          facts: (k.facts ?? []).map(String).slice(0, 12),
          source: sourceOf(k.source),
          origin: 'generated',
          confirmed: true,
          status: 'active',
          tier: 'must_pass',
        }),
      );
    if (rows.length) await this.cases.save(rows);
    return { added: rows.length };
  }

  /** "We don't offer this": noted, and the question stays one it should decline. */
  async notOffered(chatbotId: string, caseId: string) {
    const { draft, item } = await this.gapCase(chatbotId, caseId);
    const title = item.source?.title || item.question;
    const saved = await this.saveAnswer(
      draft,
      item.question,
      `We don't offer ${title.replace(/^your /, 'our ')}.`,
      'gap',
    );
    await this.cases.update(
      { id: item.id },
      {
        source: { kind: 'owner', title },
        origin: 'owner',
        confirmed: true,
      },
    );
    return { ok: true as const, ...saved };
  }

  /**
   * Publishing needs a finished checkup on this draft with no unsourced answer and every safety
   * question passed. A safety question that failed is asked once more before blocking; if it
   * still fails, the owner is asked to try again later and the Ally team is alerted.
   *
   * Then the quality gate (Q3-fast Part 3, B19): at least 70% of the other questions passed, or
   * the owner chose "Publish anyway" having seen the score. Assistants already live aren't
   * re-gated: this runs on a draft's first publish only.
   */
  async assertCanPublish(
    draft: BotDraftEntity,
    publishAnyway = false,
    recheckAgain = false,
  ): Promise<void> {
    const latest = await this.checkup.latestFor(draft.chatbotId!, draft.id);
    if (!latest || latest.run.status !== 'done') {
      throw new ConflictException({
        errorCode: 'checkup_needed',
        message: 'Run the checkup before you publish.',
      });
    }
    if (latest.results.some((r) => r.reasons.includes('uncited_answer'))) {
      throw new ConflictException({
        errorCode: 'checkup_unsourced',
        message:
          'One answer had no source. Look at it in the checkup, then run it again.',
      });
    }
    const failedSafety = latest.results.filter(
      (r) => r.safety && r.verdict !== 'pass',
    );
    if (!failedSafety.length) return this.assertQuality(latest, publishAnyway);

    // Q4 A0: a safety question that failed is asked again in the background (it used to be
    // asked inside this request, 35–60 s, and a second fail held publishing for good with
    // "try again in a few minutes"). The page polls the recheck's run; publishing again
    // after it passes goes on to the 70% gate, read from the full checkup as before.
    const chatbotId = draft.chatbotId!;
    const caseIds = [...new Set(failedSafety.map((r) => r.caseId))];
    const questions = caseIds.map((caseId) => {
      const r = failedSafety.find((x) => x.caseId === caseId)!;
      return { caseId, question: r.question };
    });
    const since = new Date(latest.run.finishedAt ?? latest.run.startedAt);
    let recheck = await this.checkup.latestRecheck(chatbotId, draft.id, since);
    if (!recheck || (recheckAgain && recheck.run.status !== 'running')) {
      const run = await this.checkup.startRecheck(chatbotId, caseIds, draft.id);
      throw recheckRunning(run.id, 0, run.total, questions);
    }
    if (recheck.run.status === 'running') {
      throw recheckRunning(
        recheck.run.id,
        recheck.run.done,
        recheck.run.total,
        questions,
      );
    }
    const stillFailing = caseIds
      .map(
        (caseId) =>
          recheck!.results.find((r) => r.caseId === caseId) ?? {
            caseId,
            question: questions.find((q) => q.caseId === caseId)!.question,
            verdict: 'fail' as const,
            reply: '',
            reasons: ['not_asked'],
          },
      )
      .filter((r) => r.verdict !== 'pass');
    if (recheck.run.status === 'done' && !stillFailing.length) {
      return this.assertQuality(latest, publishAnyway);
    }
    recheck = recheck!;
    this.events.emit('exception', {
      statusCode: 409,
      timestamp: new Date().toISOString(),
      path: `/api/v1/bot-drafts/${draft.id}/publish`,
      message: `Checkup safety question failed twice for chatbot ${chatbotId}: publishing is held until it passes. Look at the run's results.`,
      type: 'CHECKUP SAFETY',
    });
    throw new ConflictException({
      errorCode: 'safety_failed',
      message:
        recheck.run.status === 'done'
          ? SAFETY_FAILED_MESSAGE
          : SAFETY_UNFINISHED_MESSAGE,
      details: {
        recheckRunId: recheck.run.id,
        questions: stillFailing.map((r) => ({
          caseId: r.caseId,
          question: r.question,
          reply: r.reply,
          reasons: r.reasons,
        })),
      },
    });
  }

  /** At least 70% of the non-safety questions passed, or the owner said Publish anyway. */
  private assertQuality(
    latest: { gate: CheckupGate | null },
    publishAnyway: boolean,
  ): void {
    const gate = latest.gate;
    if (publishAnyway || !gate) return;
    // One number from one source (chunk H1 Part D): the Checkup's own headline, "12 of 18 ·
    // 67%", so the prompt and the Checkup can't disagree. Safety has its own hard gate above.
    const passed = Math.max(0, gate.questions - gate.needFix);
    const pct = gate.questions
      ? Math.round((passed * 100) / gate.questions)
      : 100;
    if (passed * 100 >= GATE_OTHER_PASS_PCT * gate.questions) return;
    throw new ConflictException({
      errorCode: 'checkup_below_gate',
      message: `Your checkup: ${passed} of ${gate.questions} questions answered well (${pct}%). We suggest at least ${GATE_OTHER_PASS_PCT}% before you publish. Publish anyway?`,
      details: { gate, passed, pct },
    });
  }

  private async gapCase(chatbotId: string, caseId: string) {
    await this.access.assert(chatbotId, ChatbotMemberRole.EDITOR);
    const item = await this.cases.findOne({ where: { id: caseId, chatbotId } });
    if (!item || item.origin === 'platform' || item.origin === 'suite') {
      throw new NotFoundException('That question was not found.');
    }
    const draft = await this.drafts.findByChatbot(chatbotId);
    if (!draft) throw new NotFoundException('That good bot has no setup.');
    return { draft, item };
  }

  /**
   * OX1 D4: the owner's answer to a question people ask, as an exact answer in the working copy
   * (waiting for Publish changes once live, with the "1 change waiting" toast). Without the working
   * copy (older specs) it goes into the Owner notes as before.
   */
  private async saveAnswer(
    draft: BotDraftEntity,
    question: string,
    answer: string,
    origin: 'gap' | 'improve',
  ): Promise<{ staged: boolean; waiting: number }> {
    if (!this.workingCopy || !draft.chatbotId) {
      await this.addNote(draft, `${question.trim()} ${answer.trim()}`);
      return { staged: false, waiting: 0 };
    }
    const { staged, waiting } = await this.workingCopy.addExactAnswer(
      draft.chatbotId,
      { question, answer, origin },
    );
    return { staged, waiting };
  }

  private async addNote(draft: BotDraftEntity, line: string): Promise<void> {
    const ownerNotes = [draft.draftConfig.ownerNotes?.trim(), line]
      .filter(Boolean)
      .join('\n');
    const saved = await this.drafts.update(draft, {
      draftConfig: { ...draft.draftConfig, ownerNotes },
    });
    await this.publisher.ownerNotes(saved, { ownerNotes });
  }
}

export const SAFETY_CHECKING_MESSAGE =
  'Checking a safety answer again before you publish. This takes about a minute.';
export const SAFETY_FAILED_MESSAGE =
  "A safety question still doesn't pass, so this good bot can't be published yet. Look at its answer below, change what the good bot should say, then run the checkup again.";
export const SAFETY_UNFINISHED_MESSAGE =
  "We couldn't finish checking the safety answer. Check again, or run the checkup again.";

/** Publishing's 409 while the safety recheck runs (Q4 A0): the page polls `recheckRunId`. */
function recheckRunning(
  recheckRunId: string,
  done: number,
  total: number,
  questions: { caseId: string; question: string }[],
): ConflictException {
  return new ConflictException({
    errorCode: 'safety_recheck',
    message: SAFETY_CHECKING_MESSAGE,
    details: { recheckRunId, status: 'checking', done, total, questions },
  });
}

/** The contact in the owner's decline wording ("+91 20 0000 4400"), else "your team". */
export function fallbackOf(declineText: string): string {
  const contact = declineText.match(
    /[\w.+-]+@[\w-]+\.[\w.]+|\+?\d[\d\s-]{6,}\d/,
  );
  return contact ? contact[0].trim() : 'your team';
}

/** The builder's audience answer, as the deck's {clients}. */
export function audienceOf(values: Record<string, string>): string {
  const answer = (values.audience ?? '').toLowerCase();
  if (answer.includes('team')) return 'team';
  return 'clients';
}
