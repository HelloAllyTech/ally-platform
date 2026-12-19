import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { AgentGatewayTokenService } from 'src/agent-gateway/agent-gateway-token.service';
import { FeatureToggleKey } from 'src/authorization/constants/admin-feature-toggle.constants';
import { FeatureToggleService } from 'src/authorization/service/feature-toggle.service';
import { modelPrices } from 'src/debrief/util/debrief-budget.util';
import { LlmTargetResolverService } from 'src/llm/service/llm-target-resolver.service';
import { LoggerService } from 'src/logger/logger.service';
import {
  PRODUCT_HUB_AGENT_ANSWER,
  PRODUCT_HUB_AGENT_REQUEST,
} from 'src/prompt/contracts';
import { PromptSharedService } from 'src/prompt/service/prompt-shared.service';
import { HubModelsService, pickHubModel } from '../hub-models';
import type { ReporterContextDto } from 'src/product-roadmap/dto/roadmap-opportunity.dto';
import { CaptureService } from '../capture/capture.service';
import {
  cleanWords,
  contentWords,
  istDayStart,
} from '../capture/capture.rules';
import type { InterviewRoleSpec } from '../interview/interview-ai.client';
import {
  activityLine,
  isLifecycleKind,
  lifecycleLine,
  mergeActivity,
} from './activity.rules';
import {
  AGENT_MODES,
  BASE_COMPOSER_LABELS,
  COMPOSER_KINDS,
  COMPOSER_LABELS,
  FRONT_DOOR_LIMITS,
  HUB_AGENT_ACTIONS,
  HUB_AGENT_CANNOT,
  HUB_AGENT_GATEWAY,
  HUB_AGENT_READ_TOOLS,
  KIND_READING,
  PICKED_KIND,
  AUTO_KIND,
  PRODUCT_HUB_AGENT_TASK_ID,
  type AgentMode,
  type ComposerKind,
  type ComposerLabel,
} from './front-door.constants';
import {
  canSeeIdea,
  hubPaths,
  inputHash,
  keepSeenCitations,
  oppCodeIn,
  rankSearch,
  type Asker,
  type Citation,
} from './front-door.rules';
import {
  FRONT_DOOR_STORE,
  type ActivityRow,
  type AgentRunRow,
  type FrontDoorStorePort,
  type SightIdeaRow,
} from './front-door.store';
import { HUB_AGENT_AI, type HubAgentAiPort } from './hub-agent-ai.client';
import { HUB_AGENT_TOOL_DEFS } from './hub-agent-tool-defs';
import { HubAgentSourceAccess } from './hub-agent-sources';
import {
  HUB_BUG_REPORTS,
  type FiledBugReport,
  type HubBugReportsPort,
} from './hub-bug-reports';
import { HUB_CLASSIFIER, type HubClassifier } from './hub-classifier';
import {
  HUB_KIND_READER,
  readKind,
  type AutoKind,
  type HubKindReader,
  type KindReading,
} from './hub-kind-reader';
import { NotesService } from '../notes/notes.service';

export interface AgentReply {
  runId: string;
  /** 12-15: the question chat this answer is in (its first run); send it back to ask again. */
  chatId: string;
  status: 'finished' | 'budget_spent' | 'failed' | 'capped';
  text: string;
  citations: Citation[];
  actions: {
    id: string;
    action: string;
    summary: string;
    undoable: boolean;
    undone: boolean;
  }[];
}

const NOT_FOUND = "We couldn't find that.";

/** 12-15: question chats. How many Recent chats lists, and how much of a chat a follow-up reads. */
const QUESTION_CHATS_MAX = 50;
const CHAT_HISTORY_TURNS = 4;
const CHAT_HISTORY_ANSWER_CHARS = 800;
const CHAT_TITLE_CHARS = 80;

/** A question chat's title: its first message, on one line, cut at a word. */
export const chatTitle = (words: string): string => {
  const line = words.replace(/\s+/g, ' ').trim();
  if (line.length <= CHAT_TITLE_CHARS) return line;
  const cut = line.slice(0, CHAT_TITLE_CHARS);
  const space = cut.lastIndexOf(' ');
  return `${(space > 40 ? cut.slice(0, space) : cut).trimEnd()}…`;
};

/**
 * What a follow-up in a question chat sends the Hub agent: the chat so far (its last few
 * messages, each answer cut short), then the new message. The run keeps only the new words.
 */
export const withChatHistory = (
  runs: { words: string; answer: Record<string, unknown> | null }[],
  words: string,
): string => {
  const earlier = runs.slice(-CHAT_HISTORY_TURNS).map((r) => {
    const text = typeof r.answer?.text === 'string' ? r.answer.text : '';
    return `Asked: ${r.words}\nThe Hub answered: ${
      text.slice(0, CHAT_HISTORY_ANSWER_CHARS) || '(no answer)'
    }`;
  });
  if (!earlier.length) return words;
  return `Earlier in this chat:\n\n${earlier.join('\n\n')}\n\nNow asked: ${words}`;
};

/** What Home's reply needs about a bug filed from the composer (chunk 10l). */
export interface ComposerBug extends FiledBugReport {
  /** The Hub's page for it (its Bugs section finds the bug by the report id). */
  path: string;
}

const monthStart = (now: Date) =>
  new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));

/**
 * The Hub's front door (chunk 10c): the one composer, search, the activity log and the Hub
 * agent's runs. Every entry checks the asker holds PRODUCT_HUB, and every read is filtered by
 * what the asker could open themselves (PRD principle 10; `canSeeIdea`).
 */
@Injectable()
export class FrontDoorService {
  private readonly logger = LoggerService.getInstance(FrontDoorService.name);

  constructor(
    @Inject(FRONT_DOOR_STORE) private readonly store: FrontDoorStorePort,
    @Inject(HUB_CLASSIFIER) private readonly classifier: HubClassifier,
    @Inject(HUB_AGENT_AI) private readonly ai: HubAgentAiPort,
    private readonly captures: CaptureService,
    private readonly toggles: FeatureToggleService,
    private readonly tokens: AgentGatewayTokenService,
    private readonly prompts: PromptSharedService,
    private readonly resolver: LlmTargetResolverService,
    /** Chunk 10l: the bug kind. Absent (a test world, an older wiring) means it is off. */
    @Optional()
    @Inject(HUB_BUG_REPORTS)
    private readonly bugs?: HubBugReportsPort,
    /** hub-qa 12-11: the Manual and Analytics reads. Absent (a test world) means none. */
    @Optional() private readonly sources?: HubAgentSourceAccess,
    /** 12-15: the Note kind. Absent (a test world) means a note can't be saved. */
    @Optional() private readonly notes?: NotesService,
    /** 12-17: Settings › Models (absent in older specs: today's models). */
    @Optional() private readonly models?: HubModelsService,
    /** 12-18: Home's one box (absent in older specs: the box asks the person every time). */
    @Optional()
    @Inject(HUB_KIND_READER)
    private readonly kindReader?: HubKindReader,
  ) {}

  // ── The composer ────────────────────────────────────────────────────────────

  async composer(
    userId: number,
    input: {
      words: unknown;
      source?: unknown;
      /** The screen, browser, OS and time, as the sidebar's bug form collects them (chunk 10l). */
      context?: ReporterContextDto | null;
      /** 12-15: the question chat this was asked in (its first run's id), to carry it on. */
      chatId?: unknown;
      /**
       * 12-15: the kind picked on Home's capture control; given, no classifier reads it.
       * 12-18: `auto` is Home's one box: the decision model reads the kind (`autoRead`).
       */
      kind?: unknown;
    },
    now: Date = new Date(),
    tenantId: string | null = null,
  ) {
    await this.assertHub(userId);
    const words = cleanWords(input.words);
    if (!words) throw new BadRequestException('Write or say something first.');
    const kind = COMPOSER_KINDS.includes(input.kind as ComposerKind)
      ? (input.kind as ComposerKind)
      : null;
    // 12-15: a note is saved as it is, with a one-line reply: no chat, no answer, no interview.
    if (kind === 'note') return this.saveNote(userId, words, input.source);
    if (input.kind === AUTO_KIND) {
      return this.autoRead(userId, words, input, now, tenantId);
    }
    if (kind === 'bug' && !this.bugs) {
      throw new BadRequestException("Bugs can't be filed from here right now.");
    }
    const chat = await this.openChat(userId, input.chatId);
    // Chunk 10l: "something's broken" is offered to the classifier only with the Hub setting on.
    const bugsOn = await this.bugKindOn();
    const labels = bugsOn ? COMPOSER_LABELS : BASE_COMPOSER_LABELS;

    // 12-15: a picked kind is the reading; the classifier is asked only when none was picked.
    const overCap =
      !kind &&
      (await this.store.classifyCallsSince(userId, istDayStart(now))) >=
        FRONT_DOOR_LIMITS.DAILY_CLASSIFY_CAP;
    const reading = kind
      ? {
          label: KIND_READING[kind],
          modelLabel: null,
          confidence: null,
          model: null,
          error: PICKED_KIND,
        }
      : overCap
        ? {
            label: 'question' as ComposerLabel,
            modelLabel: null,
            confidence: null,
            model: null,
            error: 'daily_cap',
          }
        : await this.classifier.classify('composer_intent', words, { labels });
    const decisionId = await this.store.insertDecision({
      kind: 'composer_intent',
      askerUserId: userId,
      inputHash: inputHash(words),
      label: reading.label,
      modelLabel: reading.modelLabel,
      confidence: reading.confidence,
      model: reading.model,
      error: reading.error,
    });
    const base = {
      decisionId,
      reading: reading.label,
      confidence: reading.confidence,
    };
    if (reading.label === 'idea') {
      const capture = await this.captures.capture(userId, {
        words,
        source: input.source,
      });
      // 12-15: an idea said in a question chat: the chat becomes that idea.
      if (chat) await this.store.linkChatIdea(chat.id, capture.idea.id);
      return { ...base, capture };
    }
    // A picked Bug is filed whatever the "Home reports bugs" setting says: that setting gates the
    // classifier guessing bugs, not a person choosing Bug (owner, 12-15).
    if (reading.label === 'broken' && (bugsOn || kind === 'bug') && this.bugs) {
      // Decided by the product owner: a bug skips the idea interview and goes straight to Bug
      // Hunter, filed exactly as the sidebar's "Report a bug" files it. Never a Hub idea.
      const filed = await this.bugs.file({
        userId,
        tenantId,
        words,
        context: input.context ?? null,
      });
      const bug: ComposerBug = { ...filed, path: hubPaths.bugReport(filed.id) };
      return { ...base, bug };
    }
    const reply = await this.runAgent(
      userId,
      reading.label === 'request' ? 'request' : 'answer',
      words,
      decisionId,
      now,
      chat,
    );
    return reading.label === 'request'
      ? { ...base, request: reply }
      : { ...base, answer: reply };
  }

  /**
   * 12-18 (owner): Home's one box. The decision model reads what the message is; code acts only
   * on a clear reading (`readKind`). Otherwise nothing is done: the reply is `unsure` with the
   * choices, most likely first, and the person sends it again as the kind they pick. A bug is
   * filed only with "Home reports bugs" on. Logged as a decision with `error` = `auto`, so
   * "This was a question" / "Save as a note" can correct only what the model read.
   */
  private async autoRead(
    userId: number,
    words: string,
    input: {
      source?: unknown;
      context?: ReporterContextDto | null;
      chatId?: unknown;
    },
    now: Date,
    tenantId: string | null,
  ) {
    const bugsOn = await this.bugKindOn();
    const overCap =
      (await this.store.classifyCallsSince(userId, istDayStart(now))) >=
      FRONT_DOOR_LIMITS.DAILY_CLASSIFY_CAP;
    const reading: KindReading = overCap
      ? { probabilities: {}, model: null, error: 'daily_cap' }
      : this.kindReader
        ? await this.kindReader.read(words)
        : { probabilities: {}, model: null, error: 'no reader' };
    const decision = readKind(reading, bugsOn);
    const ranked = (
      Object.entries(reading.probabilities) as [AutoKind, number][]
    ).sort((a, b) => b[1] - a[1]);
    const decisionId = await this.store.insertDecision({
      kind: 'composer_intent',
      askerUserId: userId,
      inputHash: inputHash(words),
      label: decision.act ?? 'unsure',
      modelLabel: ranked[0]?.[0] ?? null,
      confidence: decision.p,
      model: reading.model,
      error: decision.act ? AUTO_KIND : (reading.error ?? decision.reason),
    });
    const base = { decisionId, confidence: decision.p };
    if (decision.act === null) {
      // The choices the box offers, most likely first: a request is asked as a question.
      const order: ('note' | 'question' | 'bug')[] = [];
      for (const [k] of ranked) {
        const c = k === 'broken' ? 'bug' : k === 'request' ? 'question' : k;
        if (!order.includes(c)) order.push(c);
      }
      for (const c of ['note', 'question', 'bug'] as const) {
        if (!order.includes(c)) order.push(c);
      }
      return {
        ...base,
        reading: 'unsure' as const,
        choices: this.bugs ? order : order.filter((c) => c !== 'bug'),
      };
    }
    if (decision.act === 'note') {
      if (!this.notes) {
        throw new BadRequestException("Notes can't be saved right now.");
      }
      const note = await this.notes.save(userId, {
        words,
        input: input.source,
      });
      return { ...base, reading: 'note' as const, note };
    }
    if (decision.act === 'broken' && this.bugs) {
      const filed = await this.bugs.file({
        userId,
        tenantId,
        words,
        context: input.context ?? null,
      });
      const bug: ComposerBug = { ...filed, path: hubPaths.bugReport(filed.id) };
      return { ...base, reading: 'broken' as const, bug };
    }
    const chat = await this.openChat(userId, input.chatId);
    const mode = decision.act === 'request' ? 'request' : 'answer';
    const reply = await this.runAgent(
      userId,
      mode,
      words,
      decisionId,
      now,
      chat,
    );
    return mode === 'request'
      ? { ...base, reading: 'request' as const, request: reply }
      : { ...base, reading: 'question' as const, answer: reply };
  }

  /**
   * 12-15: Home's Note kind. The note is stored as it is (never edited), and the turn is logged
   * as a decision labelled `note` so Home's thread keeps one key per message. Nothing answers it.
   */
  private async saveNote(userId: number, words: string, source: unknown) {
    if (!this.notes) {
      throw new BadRequestException("Notes can't be saved right now.");
    }
    const note = await this.notes.save(userId, { words, input: source });
    const decisionId = await this.store.insertDecision({
      kind: 'composer_intent',
      askerUserId: userId,
      inputHash: inputHash(words),
      label: 'note',
      modelLabel: null,
      confidence: null,
      model: null,
      error: PICKED_KIND,
    });
    return {
      decisionId,
      reading: 'note' as const,
      confidence: null,
      note,
    };
  }

  /**
   * One-click correction of a reading: "This was a question" (the capture is archived and the
   * question answered) or "Save as an idea" (the words are captured). Logged as a switch.
   */
  async switchReading(
    userId: number,
    decisionId: string,
    input: {
      to: unknown;
      words: unknown;
      ideaId?: unknown;
      noteId?: unknown;
      source?: unknown;
    },
    now: Date = new Date(),
  ) {
    await this.assertHub(userId);
    const decision = await this.store.decision(decisionId);
    if (!decision || decision.askerUserId !== userId) {
      throw new NotFoundException(NOT_FOUND);
    }
    // 12-18: what Home's one box read can be corrected between note and question.
    if (decision.error === AUTO_KIND) {
      const fixed = await this.switchAutoReading(userId, decision, input, now);
      if (fixed) return fixed;
    }
    // 12-15: a note is kept as it was posted; another kind means posting it again as that kind.
    if (decision.label === 'note') {
      throw new BadRequestException(
        'A note stays a note. Post it again as another kind.',
      );
    }
    const to = input.to as ComposerLabel;
    if (!COMPOSER_LABELS.includes(to) || to === 'request' || to === 'broken') {
      throw new BadRequestException('Pick idea or question.');
    }
    // Chunk 10l, "It's an idea, not a bug": no route can withdraw a bug report, so the report
    // stays with Bug Hunter and the words are kept as a Not started idea (a note), which is NOT
    // put into an interview.
    if (decision.label === 'broken' && to !== 'idea') {
      throw new BadRequestException(
        'A bug can only be kept as an idea instead.',
      );
    }
    const words = cleanWords(input.words);
    if (!words || inputHash(words) !== (await this.hashOf(decisionId))) {
      throw new BadRequestException('That is not the message this was about.');
    }
    if (!(await this.store.setOutcome(decisionId, 'switch', to))) {
      throw new BadRequestException('This message was already changed.');
    }
    if (to === 'idea') {
      const capture = await this.captures.capture(userId, {
        words,
        source: input.source,
      });
      // 12-15: "Save as an idea" on an answer: its question chat becomes that idea.
      const run = await this.store.runOfDecision(decisionId);
      if (run && run.askerUserId === userId) {
        await this.store.linkChatIdea(run.chatId ?? run.id, capture.idea.id);
      }
      return {
        decisionId,
        reading: 'idea' as const,
        capture,
        ...(decision.label === 'broken'
          ? { fromBug: { reportKept: true } }
          : {}),
      };
    }
    if (typeof input.ideaId === 'string') {
      // Home starts a capture's interview at once, so by the time someone says "this was a
      // question" it is usually In interview: put that back first (the same step as Undo on a
      // started interview), only for the capture these words made, then archive it.
      const idea = await this.store.idea(input.ideaId, userId);
      if (
        idea &&
        idea.ownerUserId === userId &&
        idea.state === 'in_interview' &&
        cleanWords(idea.words) === words
      ) {
        await this.captures.keepAsNote(userId, idea.id);
      }
      await this.store.archiveCapture(input.ideaId, userId);
    }
    return {
      decisionId,
      reading: 'question' as const,
      answer: await this.runAgent(userId, 'answer', words, decisionId, now),
    };
  }

  /**
   * 12-18: Home's one box read a note that was a question ("This was a question": the note is
   * withdrawn, its words unchanged, and the Hub answers), or a question that was a note ("Save as
   * a note": the note is saved; the answer already given stays in the thread). Null: not one of
   * these, and the usual rules apply.
   */
  private async switchAutoReading(
    userId: number,
    decision: { id: string; label: string },
    input: { to: unknown; words: unknown; noteId?: unknown; source?: unknown },
    now: Date,
  ) {
    const noteToQuestion = decision.label === 'note' && input.to === 'question';
    const questionToNote =
      (decision.label === 'question' || decision.label === 'request') &&
      input.to === 'note';
    if (!noteToQuestion && !questionToNote) return null;
    if (!this.notes)
      throw new BadRequestException("Notes can't be changed right now.");
    const words = cleanWords(input.words);
    if (!words || inputHash(words) !== (await this.hashOf(decision.id))) {
      throw new BadRequestException('That is not the message this was about.');
    }
    if (noteToQuestion) {
      if (typeof input.noteId !== 'string') {
        throw new BadRequestException('Which note was it?');
      }
      const note = await this.notes.get(userId, input.noteId);
      if (cleanWords(note.body) !== words) {
        throw new BadRequestException(
          'That is not the message this was about.',
        );
      }
      if (!(await this.store.setOutcome(decision.id, 'switch', 'question'))) {
        throw new BadRequestException('This message was already changed.');
      }
      await this.notes.withdraw(userId, note.id, now);
      return {
        decisionId: decision.id,
        reading: 'question' as const,
        answer: await this.runAgent(userId, 'answer', words, decision.id, now),
      };
    }
    if (!(await this.store.setOutcome(decision.id, 'switch', 'note'))) {
      throw new BadRequestException('This message was already changed.');
    }
    const note = await this.notes.save(userId, { words, input: input.source });
    return { decisionId: decision.id, reading: 'note' as const, note };
  }

  /**
   * Chunk 10l, Undo on a bug filed from Home. No route can withdraw a bug report, so the report
   * stays with Bug Hunter: this records the undo for the classifier's evals, and the client puts
   * the words back in the box. Refused for anything but a `broken` reading.
   */
  async undoBugReading(userId: number, decisionId: string) {
    await this.assertHub(userId);
    const decision = await this.store.decision(decisionId);
    if (!decision || decision.askerUserId !== userId) {
      throw new NotFoundException(NOT_FOUND);
    }
    if (decision.label !== 'broken') {
      throw new BadRequestException(
        'Only a bug filed from Home is undone here.',
      );
    }
    if (!(await this.store.setOutcome(decisionId, 'undo', null))) {
      throw new BadRequestException('This message was already changed.');
    }
    return { decisionId, reportKept: true };
  }

  /** Marks a reading kept (the person moved on without undoing it). */
  async keepReading(userId: number, decisionId: string) {
    await this.assertHub(userId);
    const decision = await this.store.decision(decisionId);
    if (!decision || decision.askerUserId !== userId) {
      throw new NotFoundException(NOT_FOUND);
    }
    await this.store.setOutcome(decisionId, 'none', null);
    return { ok: true };
  }

  /** Undo one action a request run took for this asker. */
  async undoAction(userId: number, actionId: string) {
    await this.assertHub(userId);
    const action = await this.store.action(actionId);
    if (!action || action.askerUserId !== userId) {
      throw new NotFoundException(NOT_FOUND);
    }
    if (!action.undoable) {
      throw new BadRequestException("This one can't be undone here.");
    }
    if (action.undoneAt) return { undone: true };
    const input = action.input as Record<string, string>;
    switch (action.action) {
      case 'hub_close_idea':
        await this.captures.reopen(userId, input.ideaId);
        break;
      case 'hub_link_ideas':
        await this.captures.unlink(userId, input.ideaId, input.linkedId);
        break;
      case 'hub_start_interview':
        await this.captures.keepAsNote(userId, input.ideaId);
        break;
      default:
        throw new BadRequestException("This one can't be undone here.");
    }
    await this.store.markUndone(actionId);
    const run = await this.store.run(action.runId);
    if (run?.decisionId) {
      await this.store.setOutcome(run.decisionId, 'undo', null);
    }
    return { undone: true };
  }

  // ── Search and the activity log ─────────────────────────────────────────────

  async search(userId: number, query: unknown) {
    await this.assertHub(userId);
    return this.searchAs(await this.asker(userId), query);
  }

  /** Search as `asker`: only what they may see, re-checked in code on every result. */
  async searchAs(asker: Asker, query: unknown) {
    const q =
      typeof query === 'string'
        ? query.trim().slice(0, FRONT_DOOR_LIMITS.SEARCH_QUERY_MAX)
        : '';
    if (q.length < 2) return { query: q, results: [] };
    const code = oppCodeIn(q);
    const tokens = [...contentWords(q)].filter((t) => t.length >= 3);
    const candidates = await this.store.searchCandidates(
      asker.userId,
      asker.isProductOwner,
      tokens.length ? tokens : [q.toLowerCase()],
      code,
    );
    const ranked = rankSearch(q, candidates);
    const results = [];
    for (const r of ranked) {
      const idea = await this.store.idea(
        (r as unknown as { ideaId: string }).ideaId,
        asker.userId,
      );
      if (!idea || !canSeeIdea(asker, idea)) continue;
      results.push({
        kind: r.kind,
        id: r.kind === 'opportunity' ? r.code : idea.id,
        ideaId: idea.id,
        title: idea.title,
        code: r.code,
        state: idea.state,
        /** Set when the result is an old Roadmap bug report: the admin tags it Bug, not Idea. */
        bugReportId: r.bugReportId ?? null,
        path:
          r.kind === 'opportunity' && r.code
            ? hubPaths.opportunity(r.code)
            : hubPaths.idea(idea.id),
        score: r.score,
      });
    }
    return { query: q, results };
  }

  async ideaActivity(userId: number, ideaId: string) {
    await this.assertHub(userId);
    const asker = await this.asker(userId);
    const idea = await this.store.idea(ideaId, userId);
    if (!idea || !canSeeIdea(asker, idea))
      throw new NotFoundException(NOT_FOUND);
    return {
      items: this.lines(
        await this.store.activity({ ideaId }, FRONT_DOOR_LIMITS.ACTIVITY_MAX),
      ),
    };
  }

  async opportunityActivity(userId: number, code: string) {
    await this.assertHub(userId);
    const opp = await this.store.opportunityIdea(code);
    if (!opp) throw new NotFoundException(NOT_FOUND);
    const asker = await this.asker(userId);
    const idea = await this.store.idea(opp.ideaId, userId);
    if (!idea || !canSeeIdea(asker, idea))
      throw new NotFoundException(NOT_FOUND);
    return {
      items: this.lines(
        await this.opportunityRows(
          { ideaId: opp.ideaId, opportunityId: opp.id },
          FRONT_DOOR_LIMITS.ACTIVITY_MAX,
        ),
      ),
    };
  }

  /**
   * An Opportunity's activity: the event inbox merged with its lifecycle events and PRD versions
   * (hub-fixes 12-10: those live in their own tables, so the log used to miss them).
   */
  async opportunityRows(
    where: { ideaId: string; opportunityId: string },
    limit: number,
  ): Promise<ActivityRow[]> {
    const [inbox, lifecycle] = await Promise.all([
      this.store.activity(where, limit),
      this.store.lifecycleActivity(where, limit),
    ]);
    return mergeActivity(inbox, lifecycle, limit);
  }

  lines(rows: ActivityRow[]) {
    return rows.map((r) => ({
      id: r.id,
      kind: r.kind,
      text: isLifecycleKind(r.kind)
        ? lifecycleLine(r.kind, r.payload ?? {})
        : activityLine(r.kind, r.payload ?? {}),
      actor:
        r.actorKind === 'person'
          ? { kind: 'person' as const, name: r.actorName ?? 'Someone' }
          : { kind: r.actorKind, name: null },
      at: r.createdAt,
    }));
  }

  // ── Reads the Hub agent's tools use (always as the asker) ───────────────────

  async asker(userId: number): Promise<Asker> {
    const po = await this.store.productOwnerUserId();
    return { userId, isProductOwner: po != null && Number(po) === userId };
  }

  /** The idea as the asker may see it, or null (hidden and missing look the same). */
  async visibleIdea(
    asker: Asker,
    ideaId: string,
  ): Promise<SightIdeaRow | null> {
    const idea = await this.store.idea(ideaId, asker.userId);
    return idea && canSeeIdea(asker, idea) ? idea : null;
  }

  async visibleOldRoadmap(asker: Asker, code: string) {
    const idea = await this.store.ideaByOldCode(code, asker.userId);
    return idea && canSeeIdea(asker, idea) ? idea : null;
  }

  /** The open questions on the asker's own ideas (not part of Needs you; see the store). */
  async ownIdeaQuestions(asker: Asker) {
    return this.store.ownIdeaQuestions(asker.userId);
  }

  // ── Running the Hub agent ───────────────────────────────────────────────────

  /**
   * Revamp R6: "Ask the Hub" about text in a draft PRD. The answer mode (read tools only), with the
   * same caps as the composer; the words say which idea and text it is about.
   */
  async askAbout(userId: number, words: string, now: Date = new Date()) {
    await this.assertHub(userId);
    return this.runAgent(
      userId,
      'answer',
      cleanWords(words) ?? words,
      null,
      now,
    );
  }

  // ── Question chats (12-15) ──────────────────────────────────────────────────

  /** My question chats that are not an idea yet, for Recent chats: newest activity first. */
  async questionChats(userId: number) {
    await this.assertHub(userId);
    const rows = await this.store.questionChats(userId, QUESTION_CHATS_MAX);
    const chats: {
      id: string;
      title: string;
      activityAt: Date;
      kind: 'question' | 'note';
    }[] = rows.map((r) => ({
      id: r.id,
      title: chatTitle(r.words),
      activityAt: r.activityAt,
      kind: 'question',
    }));
    // 12-15: my notes join Recent chats, tagged Note (withdrawn ones are left out).
    const notes = this.notes ? await this.notes.mine(userId) : [];
    return [
      ...chats,
      ...notes.map((n) => ({
        id: n.id,
        title: n.title,
        activityAt: n.createdAt,
        kind: 'note' as const,
      })),
    ].sort((a, b) => +b.activityAt - +a.activityAt);
  }

  /**
   * One of my question chats, message by message. Once it became an idea, `ideaId` says which,
   * and the client opens the idea instead. Someone else's chat is not found.
   */
  async questionChat(userId: number, chatId: string) {
    await this.assertHub(userId);
    const first = await this.store.run(chatId);
    if (!first || first.askerUserId !== userId || first.chatId) {
      throw new NotFoundException(NOT_FOUND);
    }
    const runs = await this.store.chatRuns(chatId);
    return {
      id: chatId,
      title: chatTitle(first.words),
      ideaId: first.ideaId ?? null,
      turns: runs.map((r) => {
        const answer = (r.answer ?? {}) as {
          text?: unknown;
          citations?: unknown;
        };
        return {
          runId: r.id,
          words: r.words,
          mode: r.mode,
          status: r.status,
          text: typeof answer.text === 'string' ? answer.text : null,
          citations: Array.isArray(answer.citations) ? answer.citations : [],
          at: r.createdAt,
        };
      }),
    };
  }

  /** The chat a message was asked in: mine, a chat's first run, and not an idea yet; else none. */
  private async openChat(
    userId: number,
    chatId: unknown,
  ): Promise<{ id: string; runs: AgentRunRow[] } | null> {
    if (typeof chatId !== 'string' || !chatId) return null;
    const first = await this.store.run(chatId).catch(() => null);
    if (
      !first ||
      first.askerUserId !== userId ||
      first.chatId ||
      first.ideaId
    ) {
      return null;
    }
    return { id: first.id, runs: await this.store.chatRuns(first.id) };
  }

  private async runAgent(
    userId: number,
    mode: AgentMode,
    words: string,
    decisionId: string | null,
    now: Date,
    chat: { id: string; runs: AgentRunRow[] } | null = null,
  ): Promise<AgentReply> {
    if (!AGENT_MODES.includes(mode)) throw new BadRequestException();
    await this.store.reapStaleRuns(
      new Date(now.getTime() - FRONT_DOOR_LIMITS.STALE_RUN_MS),
    );
    const [today, month] = await Promise.all([
      this.store.spentSince(istDayStart(now), userId),
      this.store.spentSince(monthStart(now)),
    ]);
    const capUsd =
      mode === 'request'
        ? FRONT_DOOR_LIMITS.REQUEST_CAP_USD
        : FRONT_DOOR_LIMITS.ANSWER_CAP_USD;
    const runId = await this.store.insertRun({
      askerUserId: userId,
      decisionId,
      mode,
      words,
      capUsd,
      chatId: chat?.id ?? null,
    });
    const chatId = chat?.id ?? runId;
    if (
      today + capUsd > FRONT_DOOR_LIMITS.DAILY_AGENT_USD ||
      month + capUsd > FRONT_DOOR_LIMITS.MONTHLY_AGENT_USD
    ) {
      await this.store.finishRun(runId, {
        status: 'budget_spent',
        costUsd: 0,
        answer: null,
        steps: [],
        error: 'cap',
      });
      return {
        runId,
        chatId,
        status: 'capped',
        text: "The Hub can't answer more today: it has reached its spending limit. Search still works, and you can save this as an idea.",
        citations: [],
        actions: [],
      };
    }

    let result;
    try {
      result = await this.ai.run(
        await this.request(
          userId,
          runId,
          mode,
          chat ? withChatHistory(chat.runs, words) : words,
          capUsd,
        ),
      );
    } catch (e) {
      this.logger.warn(
        `[PRODUCT_HUB_AGENT] run ${runId}: ${(e as Error).message}`,
      );
      result = {
        status: 'failed' as const,
        steps: [],
        estimated_cost_usd: 0,
        answer: null,
        error: (e as Error).message,
      };
    }
    const run = await this.store.run(runId);
    const seen = this.seenOf(run?.toolCalls ?? []);
    const citations = keepSeenCitations(result.answer?.refs, seen);
    const text =
      typeof result.answer?.text === 'string' && result.answer.text.trim()
        ? result.answer.text.trim().slice(0, FRONT_DOOR_LIMITS.ANSWER_MAX)
        : result.status === 'budget_spent'
          ? 'That took more looking up than one answer is allowed. Try asking about one idea or Opportunity.'
          : "The Hub couldn't answer that just now. Try again, or save it as an idea.";
    await this.store.finishRun(runId, {
      status: result.status,
      costUsd: Number(result.estimated_cost_usd) || 0,
      answer: { text, citations },
      steps: result.steps ?? [],
      error: result.error ?? null,
    });
    const actions = await this.store.actions(runId);
    return {
      runId,
      chatId,
      status: result.status,
      text,
      citations,
      actions: actions.map((a) => ({
        id: a.id,
        action: a.action,
        summary: String((a.result as { summary?: string })?.summary ?? ''),
        undoable: a.undoable,
        undone: !!a.undoneAt,
      })),
    };
  }

  /** Every source a read tool returned in this run, by ref. */
  private seenOf(calls: Record<string, unknown>[]): Map<string, Citation> {
    const map = new Map<string, Citation>();
    for (const c of calls) {
      if (c.tool !== 'seen' || !Array.isArray(c.sources)) continue;
      for (const s of c.sources as (Citation & { ref: string })[]) {
        if (s?.ref)
          map.set(s.ref, {
            kind: s.kind,
            id: s.id,
            label: s.label,
            path: s.path,
          });
      }
    }
    return map;
  }

  private async request(
    userId: number,
    runId: string,
    mode: AgentMode,
    words: string,
    capUsd: number,
  ) {
    const promptCode =
      mode === 'request'
        ? PRODUCT_HUB_AGENT_REQUEST.code
        : PRODUCT_HUB_AGENT_ANSWER.code;
    const role = await this.role(promptCode);
    const tools: string[] = [...HUB_AGENT_READ_TOOLS];
    // hub-qa 12-11: the Manual and Analytics, only for an asker who may open those screens.
    if (this.sources) {
      tools.push(...(await this.sources.allowed(userId).catch(() => [])));
    }
    if (mode === 'request') tools.push(...HUB_AGENT_ACTIONS, HUB_AGENT_CANNOT);
    return {
      run_id: runId,
      mode,
      words,
      gateway_url: this.tokens.gatewayUrl(),
      token: this.tokens.sign({ agent: HUB_AGENT_GATEWAY, runId, tools }),
      cap_usd: capUsd,
      prices: modelPrices([role.model, role.backup_model]),
      role,
      tools: HUB_AGENT_TOOL_DEFS.filter((t) => tools.includes(t.name)).map(
        (t) => ({ ...t, input_schema: { ...t.input_schema } }),
      ),
      settings: { max_steps: FRONT_DOOR_LIMITS.AGENT_MAX_STEPS },
    };
  }

  private async role(promptCode: string): Promise<InterviewRoleSpec> {
    const system = (await this.prompts.getPromptByCode(promptCode)) ?? '';
    if (!system.trim()) throw new Error(`No text for prompt ${promptCode}.`);
    // 12-17: the prompt's model, else Settings › Models' drafter; the backup from Settings › Models.
    const target = await pickHubModel(this.models, {
      taskId: PRODUCT_HUB_AGENT_TASK_ID,
      role: 'drafter',
      promptCode,
    });
    return {
      task_id: PRODUCT_HUB_AGENT_TASK_ID,
      prompt_code: promptCode,
      system,
      schema_name: 'submit_answer',
      answer_schema: {},
      model: target.model,
      backup_model: target.backup,
      max_tokens: FRONT_DOOR_LIMITS.AGENT_MAX_TOKENS,
    };
  }

  /** The Hub setting `composerReportsBugs`; a failed read is off (the safe side). */
  private async bugKindOn(): Promise<boolean> {
    if (!this.bugs) return false;
    return this.bugs.on().catch(() => false);
  }

  private async hashOf(decisionId: string): Promise<string | null> {
    return (await this.store.decision(decisionId))?.inputHash ?? null;
  }

  private async assertHub(userId: number): Promise<void> {
    const ok = await this.toggles
      .hasToggle(userId, FeatureToggleKey.PRODUCT_HUB)
      .catch(() => false);
    if (!ok) throw new ForbiddenException();
  }
}
