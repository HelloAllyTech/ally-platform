import { BadRequestException, Injectable, Optional } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { buildAgentQuestion } from 'src/llm-agent/runtime/agent-question.util';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ChatbotTemplateInstall } from 'src/bot-draft/entity/chatbot-template-install.entity';
import { TemplateRegistryService } from 'src/bot-draft/templates/template-registry.service';
import { servedLibraryTemplateById } from 'src/bot-draft/templates/library-session-templates';
import { templateById } from 'src/chatbot/templates/templates';
import { LoggerService } from 'src/logger/logger.service';
import {
  EMERGENCY_UNLOCK_REASONS,
  INTERVIEW_OPENING,
  INTERVIEW_TOPICS,
  InterviewMode,
  essentialTopics,
  InterviewStageId,
  InterviewUnlockReason,
  topicById,
} from '../config/interview.config';
import { AssistantCopilotRole } from '../enum/assistant-copilot.enum';
import {
  AssistantCopilotMessageRepository,
  AssistantCopilotSessionRepository,
} from '../repository/assistant-copilot.repository';
import {
  InterviewMeta,
  InterviewState,
  TemplateOpenQuestion,
  computeInterviewState,
  emptyInterviewMeta,
  essentialDone,
  essentialSteps,
  questionProblem,
  isFilled,
  readInterviewMeta,
  templateAnswerFound,
} from '../util/interview-state.util';
import { AssistantCopilotAccessService } from './assistant-copilot-access.service';
import { AssistantCopilotKnowledgeService } from './assistant-copilot-knowledge.service';
import { ConfigRegistryService } from './config-registry.service';

/** What the copilot's turn and the screen read: the state, and the values it came from. */
export interface InterviewSnapshot {
  state: InterviewState;
  values: Record<string, unknown>;
  meta: InterviewMeta | null;
}

/** Steps a turn can carry from the interview screen, applied in code before the model runs. */
export interface InterviewTurnInput {
  /** "Skip for now" / "I don't know yet" on this topic. */
  skip?: string;
  /** "Change this answer": ask this topic again. */
  revisit?: string;
  /** Resume after "Finish for now". */
  resume?: boolean;
}

/**
 * The interview (book plan P5) on top of the saved copilot: where it stands, and the few things
 * code decides rather than the model — starting it, a skip, going back to an earlier answer, the
 * emergency exit, "Finish for now" — kept on the copilot session's metadata (`interview`). The
 * stage machine is `util/interview-state.util.ts`; the list is `config/interview.config.ts`.
 *
 * Who may: the copilot's own rule, the build capability (Owner, Editor).
 */
@Injectable()
export class AssistantCopilotInterviewService {
  private readonly logger = LoggerService.getInstance(
    AssistantCopilotInterviewService.name,
  );

  constructor(
    private readonly access: AssistantCopilotAccessService,
    private readonly sessions: AssistantCopilotSessionRepository,
    private readonly messages: AssistantCopilotMessageRepository,
    private readonly registry: ConfigRegistryService,
    private readonly knowledge: AssistantCopilotKnowledgeService,
    @InjectRepository(ChatbotTemplateInstall)
    private readonly installs: Repository<ChatbotTemplateInstall>,
    @Optional() private readonly templates?: TemplateRegistryService,
  ) {}

  /** The interview's state for the screen. Persists the unlock the first time it happens. */
  async state(chatbotId: string, userId: number): Promise<InterviewState> {
    await this.access.assertMember(chatbotId, userId);
    return (await this.snapshot(chatbotId, userId)).state;
  }

  /**
   * The state with the values behind it. The first time the form unlocks it is recorded, so a
   * later edit that empties an essential never locks the form again (A4).
   */
  async snapshot(
    chatbotId: string,
    userId: number,
  ): Promise<InterviewSnapshot> {
    const session = await this.sessions.ensure(chatbotId, userId);
    const meta = readInterviewMeta(session.metadata?.interview);
    const proposed = proposedOnCards(session.metadata?.confirmations);
    const [values, sources] = await Promise.all([
      this.values(chatbotId, userId),
      this.sources(chatbotId),
    ]);
    const templateQuestions =
      meta?.mode === 'template'
        ? await this.templateQuestions(chatbotId, meta.templateId ?? null, {
            values,
            proposed,
            meta,
          })
        : [];
    const state = computeInterviewState({
      values,
      // RX1 C8b: something it knows is a real source (a document, an address or a typed
      // passage) or an explicit "add later". Exact answers are not: a phone number saved as one
      // ticked this essential, and the knowledge question was never asked.
      hasSources: sources.count > 0,
      meta,
      templateQuestions,
      proposed,
      sourcesReading: sources.reading,
    });
    if (meta && state.unlocked && !meta.unlockedAt) {
      const stamped: InterviewMeta = {
        ...meta,
        unlockedAt: new Date().toISOString(),
        unlockReason: state.unlockReason,
      };
      await this.sessions.patchMetadata(session.id, { interview: stamped });
      return { state, values, meta: stamped };
    }
    return { state, values, meta };
  }

  /**
   * Starts the interview, or resumes it. Scratch (A2) runs the full interview; template (A3, G5)
   * unlocks at once and asks only what the template leaves open. Starting again keeps everything
   * already recorded (a second click, another device), and clears "Finish for now".
   */
  async start(
    chatbotId: string,
    userId: number,
    mode: InterviewMode,
  ): Promise<InterviewState> {
    await this.access.assertMember(chatbotId, userId);
    const session = await this.sessions.ensure(chatbotId, userId);
    const existing = readInterviewMeta(session.metadata?.interview);
    let meta: InterviewMeta;
    if (existing) {
      meta = { ...existing, finishedAt: null };
    } else {
      meta = { ...emptyInterviewMeta(mode), startedBy: userId };
      if (mode === 'template') {
        const install = await this.latestInstall(chatbotId);
        meta.templateId = install?.templateId ?? null;
        meta.unlockReason = 'template';
        meta.unlockedAt = new Date().toISOString();
      }
    }
    // A2: a new scratch interview opens on its first question at once, written by code.
    const opening =
      !existing &&
      mode === 'scratch' &&
      Number(session.lastMessageSeq ?? 0) === 0;
    if (opening) meta.asked = { ...meta.asked, essentials: 1 };
    await this.sessions.patchMetadata(session.id, { interview: meta });
    if (!existing) {
      // B-C15: what was set before the start isn't one of its steps.
      const { state } = await this.snapshot(chatbotId, userId);
      meta.before = state.essentials
        .filter((e) => e.done && !e.later && !e.skipped)
        .map((e) => e.id);
      await this.sessions.patchMetadata(session.id, { interview: meta });
    }
    if (opening) {
      // FX20 D7 (B-C15): the opening's "1 of N" is the pill's N, from the same steps.
      const { state } = await this.snapshot(chatbotId, userId);
      await this.appendOpening(session.id, userId, state.essentialsTotal);
    }
    return (await this.snapshot(chatbotId, userId)).state;
  }

  /**
   * The opening question, stored as the copilot's own ask_author call and its result, so the
   * model sees on its first turn that it asked it, and the answer arrives as an ordinary reply.
   */
  private async appendOpening(
    sessionId: string,
    userId: number,
    total: number = essentialTopics().length,
  ) {
    const input = {
      prompt: INTERVIEW_OPENING.prompt,
      kind: 'freeText',
      topic: INTERVIEW_OPENING.topic,
    };
    const question = {
      ...buildAgentQuestion(input, { alwaysAllowCustom: true }),
      interview: interviewTag(INTERVIEW_OPENING.topic, 'essentials', 1, total),
    };
    const callId = `opening_${randomUUID()}`;
    await this.messages.appendMessage(sessionId, {
      role: AssistantCopilotRole.ASSISTANT,
      content: null,
      toolCalls: [{ id: callId, name: 'ask_author', input }],
      toolResults: [
        {
          toolUseId: callId,
          name: 'ask_author',
          result: {
            ok: true,
            questionId: question.id,
            note: 'Question delivered; the author answers in their next message.',
          },
        },
      ],
      metadata: {
        questions: [question],
        interviewOpening: true,
        streaming: false,
      },
      createdBy: userId,
    });
  }

  /** The emergency exit (A4, X3, X4): the form opens with the answers so far, and says why. */
  async emergencyExit(
    chatbotId: string,
    userId: number,
    reason: InterviewUnlockReason,
  ): Promise<InterviewState> {
    if (!EMERGENCY_UNLOCK_REASONS.includes(reason)) {
      throw new BadRequestException('Not an emergency exit.');
    }
    await this.access.assertMember(chatbotId, userId);
    await this.update(chatbotId, userId, (meta) =>
      meta.unlockedAt
        ? meta
        : {
            ...meta,
            unlockedAt: new Date().toISOString(),
            unlockReason: reason,
          },
    );
    return (await this.snapshot(chatbotId, userId)).state;
  }

  /** "Finish for now" (B6): only once the essentials are in. */
  async finish(chatbotId: string, userId: number): Promise<InterviewState> {
    await this.access.assertMember(chatbotId, userId);
    const { state } = await this.snapshot(chatbotId, userId);
    if (!state.canFinish && !state.unlocked) {
      throw new BadRequestException(
        'The essentials are not all in yet, so there is nothing to finish.',
      );
    }
    await this.update(chatbotId, userId, (meta) => ({
      ...meta,
      finishedAt: new Date().toISOString(),
      revisit: null,
    }));
    return (await this.snapshot(chatbotId, userId)).state;
  }

  /**
   * A turn's interview steps, applied before the model runs, so a skip is kept even when the turn
   * is then refused (no credits) or the model fails. Returns null when no interview was started.
   */
  async applyTurnInput(
    chatbotId: string,
    userId: number,
    input: InterviewTurnInput | undefined,
  ): Promise<void> {
    if (!input || (!input.skip && !input.revisit && !input.resume)) return;
    await this.update(chatbotId, userId, (meta) => {
      const next = { ...meta };
      if (input.resume) next.finishedAt = null;
      if (input.revisit) {
        if (!this.knownTopic(input.revisit)) {
          throw new BadRequestException('No such question in the interview.');
        }
        next.revisit = input.revisit;
        next.finishedAt = null;
      }
      if (input.skip) {
        if (!this.knownTopic(input.skip)) {
          throw new BadRequestException('No such question in the interview.');
        }
        const topic = topicById(input.skip);
        // "I don't know yet": put off (knowledge), or onto the to-do list. An essential the
        // copilot suggests options for stays open: the form waits for it.
        if (topic?.dontKnow === 'later') {
          next.later = unique([...next.later, input.skip]);
        } else if (!topic || topic.dontKnow === 'todo') {
          next.skipped = unique([...next.skipped, input.skip]);
        }
        if (next.revisit === input.skip) next.revisit = null;
      }
      return next;
    });
  }

  /**
   * The copilot asked a question in the interview: counted against the stage's limit. Refuses a
   * question about an essential already answered (B8: it never asks for what is already given)
   * unless the author asked to change it, and any question past the stage's limit.
   */
  async recordQuestion(
    chatbotId: string,
    userId: number,
    topicId: string,
  ): Promise<
    | { ok: true; position: number; total: number; stage: InterviewStageId }
    | { ok: false; message: string }
  > {
    const { state, meta: current } = await this.snapshot(chatbotId, userId);
    if (!state.started)
      return { ok: false, message: 'No interview is running.' };
    const problem = questionProblem(state, topicId);
    if (problem) return { ok: false, message: problem };
    const essential = state.essentials.find((e) => e.id === topicId);
    const stage: InterviewStageId = essential ? 'essentials' : 'deeper';
    await this.update(chatbotId, userId, (meta) => ({
      ...meta,
      asked: { ...meta.asked, [stage]: (meta.asked[stage] ?? 0) + 1 },
    }));
    const view = [
      ...state.essentials,
      ...state.templateQuestions,
      ...state.deeper,
    ];
    const all = view.filter((v) => v.stage === stage);
    const inStage = stage === 'essentials' ? essentialSteps(all, current) : all;
    const at = inStage.findIndex((v) => v.id === topicId);
    return {
      ok: true,
      stage,
      position:
        at < 0
          ? Math.max(1, all.findIndex((v) => v.id === topicId) + 1)
          : at + 1,
      total: at < 0 ? all.length : inStage.length,
    };
  }

  /**
   * The author answered or confirmed a topic the saved values cannot show by themselves (kept
   * English, chose the default tone, answered a template question). An essential must hold a real
   * value first: the copilot cannot mark it done by saying so.
   */
  async markAnswered(
    chatbotId: string,
    userId: number,
    topicId: string,
  ): Promise<{ ok: true } | { ok: false; message: string }> {
    const { state, values } = await this.snapshot(chatbotId, userId);
    if (!state.started)
      return { ok: false, message: 'No interview is running.' };
    if (!this.knownTopic(topicId, state)) {
      return { ok: false, message: `No interview question "${topicId}".` };
    }
    const topic = topicById(topicId);
    if (topic?.stage === 'essentials') {
      const held = topic.fields.some((f) =>
        f === 'sources'
          ? state.essentials.find((e) => e.id === 'knowledge')?.done
          : isFilled(f, values[f]),
      );
      if (!held) {
        return {
          ok: false,
          message: `"${topic.label}" has no saved value yet. Save the author's answer with change_setting first.`,
        };
      }
    }
    await this.update(chatbotId, userId, (meta) => ({
      ...meta,
      covered: unique([...meta.covered, topicId]),
      skipped: meta.skipped.filter((s) => s !== topicId),
      revisit: meta.revisit === topicId ? null : meta.revisit,
    }));
    return { ok: true };
  }

  /** A setting the copilot changed answers its topic: kept as covered without a second call. */
  async noteFieldChanged(
    chatbotId: string,
    userId: number,
    field: string,
  ): Promise<void> {
    const session = await this.sessions.ensure(chatbotId, userId);
    const meta = readInterviewMeta(session.metadata?.interview);
    if (!meta) return;
    const topics = INTERVIEW_TOPICS.filter((t) => t.fields.includes(field)).map(
      (t) => t.id,
    );
    if (!topics.length) return;
    await this.update(chatbotId, userId, (m) => ({
      ...m,
      covered: unique([...m.covered, ...topics]),
      skipped: m.skipped.filter((s) => !topics.includes(s)),
      revisit: m.revisit && topics.includes(m.revisit) ? null : m.revisit,
    }));
  }

  /** Whether an interview runs on this assistant (cheap: the session's metadata only). */
  async active(chatbotId: string, userId: number): Promise<boolean> {
    const session = await this.sessions.ensure(chatbotId, userId);
    const meta = readInterviewMeta(session.metadata?.interview);
    return Boolean(meta && !meta.finishedAt);
  }

  // ── pieces ─────────────────────────────────────────────────────────────

  private knownTopic(id: string, state?: InterviewState): boolean {
    if (topicById(id)) return true;
    return Boolean(
      id.startsWith('template:') &&
      (!state || state.templateQuestions.some((q) => q.id === id)),
    );
  }

  private async update(
    chatbotId: string,
    userId: number,
    mutate: (meta: InterviewMeta) => InterviewMeta,
  ): Promise<void> {
    const session = await this.sessions.ensure(chatbotId, userId);
    const meta = readInterviewMeta(session.metadata?.interview);
    if (!meta) return;
    await this.sessions.patchMetadata(session.id, { interview: mutate(meta) });
  }

  private async values(
    chatbotId: string,
    userId: number,
  ): Promise<Record<string, unknown>> {
    const snapshot = await this.registry.snapshot(chatbotId, userId);
    return Object.fromEntries(snapshot.fields.map((f) => [f.name, f.value]));
  }

  /** FX15 B-C5: whether the bot's helpline (the numbers every crisis reply gives) holds one. */
  private async helplineSet(chatbotId: string): Promise<boolean> {
    try {
      const [row] = (await this.installs.manager.query(
        `SELECT settings->>'helplineNumbers' AS numbers FROM chatbots WHERE id = $1`,
        [chatbotId],
      )) as { numbers: string | null }[];
      return /\d{3,}/.test(row?.numbers ?? '');
    } catch {
      return false;
    }
  }

  /** How many sources it has, and how many are still being read (RX1 C8d). */
  private async sources(
    chatbotId: string,
  ): Promise<{ count: number; reading: number }> {
    try {
      const outline = await this.knowledge.outline(chatbotId);
      return {
        count: outline.length,
        reading: outline.filter((s) => READING.has(String(s?.status ?? '')))
          .length,
      };
    } catch (error) {
      this.logger.warn(
        `Interview ${chatbotId}: sources unreadable: ${error instanceof Error ? error.message : String(error)}`,
      );
      return { count: 0, reading: 0 };
    }
  }

  private latestInstall(chatbotId: string) {
    return this.installs.findOne({
      where: { chatbotId },
      order: { installedAt: 'DESC' },
    });
  }

  /**
   * A template start's setup questions (G5): the template's authored questions are the checklist
   * of what is still open. A question its install already answered is done; the rest are asked in
   * the copilot's words. A library template asks its base template's questions; a staff-managed
   * version replaces the built-in through the registry, so staff edits change what is asked.
   */
  private async templateQuestions(
    chatbotId: string,
    templateId: string | null,
    seen: {
      values: Record<string, unknown>;
      proposed: Record<string, unknown>;
      meta: InterviewMeta | null;
    },
  ): Promise<TemplateOpenQuestion[]> {
    const install = await this.latestInstall(chatbotId);
    const id = templateId ?? install?.templateId ?? null;
    if (!id) return [];
    const baseId = servedLibraryTemplateById(id)?.base ?? id;
    const template =
      (await this.templates?.byId(baseId).catch(() => undefined))?.template ??
      templateById(baseId);
    if (!template) return [];
    const answers = (install?.setupAnswers ?? {}) as Record<string, unknown>;
    // RX1 C8a: the bot's own settings answer a question too (the copilot saves answers there,
    // never in the install's setup answers), and so does a card waiting for the author.
    const language = topicById('language')!;
    const withCards = { ...seen.values, ...seen.proposed };
    const languageSaved = essentialDone(
      language,
      seen.values,
      false,
      seen.meta,
    );
    const languageOnCard = isFilled('languages', seen.proposed.languages);
    const helplineSet = await this.helplineSet(chatbotId);
    return template.setup.map((q) => {
      const answered =
        isFilled(q.key, answers[q.key]) ||
        typeof answers[q.key] === 'boolean' ||
        templateAnswerFound(q, seen.values, {
          languageAnswered: languageSaved,
          helplineSet,
        });
      const proposed =
        !answered &&
        templateAnswerFound(q, withCards, {
          languageAnswered: languageSaved || languageOnCard,
          helplineSet,
        });
      return {
        key: q.key,
        ask: q.ask,
        kind: q.kind,
        ...(q.choices?.length ? { choices: q.choices } : {}),
        answered,
        ...(proposed ? { proposed: true } : {}),
      };
    });
  }
}

const unique = (list: string[]) => [...new Set(list)];

/** A source still being read (RX1 C8d). */
const READING = new Set(['pending', 'extracting', 'chunking', 'indexing']);

/**
 * RX1 C8a: what the change cards waiting for the author would set, by field: each part of a batch
 * card (the first draft) and each single-setting card. Knowledge, status and action cards set no
 * setting the interview reads.
 */
export function proposedOnCards(raw: unknown): Record<string, unknown> {
  if (!raw || typeof raw !== 'object') return {};
  const out: Record<string, unknown> = {};
  for (const card of Object.values(raw as Record<string, any>)) {
    if (!card || typeof card !== 'object') continue;
    if (Array.isArray(card.parts)) {
      for (const part of card.parts) {
        if (part && typeof part.field === 'string')
          out[part.field] = part.after;
      }
      continue;
    }
    const field = typeof card.field === 'string' ? card.field : '';
    if (!field || field === 'knowledge' || field === 'batch') continue;
    if (card.status || card.action) continue;
    out[field] = card.after;
  }
  return out;
}

/** What a question card carries about its place in the interview (the screen and the panel). */
export const interviewTag = (
  topic: string,
  stage: InterviewStageId,
  position: number,
  total: number,
) => ({ topic, stage, position, total });
