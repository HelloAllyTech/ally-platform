import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { FeatureToggleKey } from 'src/authorization/constants/admin-feature-toggle.constants';
import { FeatureToggleService } from 'src/authorization/service/feature-toggle.service';
import { LlmTask } from 'src/learn/enum/llm-task.enum';
import { LlmCompletionService } from 'src/llm-agent/service/llm-completion.service';
import { LoggerService } from 'src/logger/logger.service';
import { PRODUCT_HUB_COMPOSER_AGENT, renderPrompt } from 'src/prompt/contracts';
import { PromptSharedService } from 'src/prompt/service/prompt-shared.service';
import { withDefinitions } from '../decision-rules/definitions.rules';
import { HubDefinitionsService } from '../decision-rules/hub-definitions.service';
import { HubModelsService, pickHubModel } from '../hub-models';
import { CaptureService, type CaptureResult } from '../capture/capture.service';
import { cleanWords, istDayStart } from '../capture/capture.rules';
import { InterviewService } from '../interview/interview.service';
import { NeedsYouService } from '../needs-you/needs-you.service';
import {
  COMPOSER_AGENT_LIMITS,
  COMPOSER_UNDOABLE,
  PRODUCT_HUB_COMPOSER_AGENT_TASK_ID,
  failedLine,
  needsLine,
  readComposerPlan,
  simpleRule,
  whatIDid,
  type ActionResult,
  type ComposerPlan,
  type ComposerPlanContext,
  type PlannedAction,
} from './composer-agent.rules';
import {
  COMPOSER_AGENT_STORE,
  type ComposerAgentStorePort,
  type ComposerTurnRow,
} from './composer-agent.store';
import { FRONT_DOOR_STORE, type FrontDoorStorePort } from './front-door.store';

const NOT_FOUND = "We couldn't find that.";

type InterviewView = Awaited<ReturnType<InterviewService['view']>>;

/** What the admin shows for one turn: the reply and what each action did (Undo by index). */
export interface ComposerTurnView {
  id: string;
  ideaId: string | null;
  words: string;
  mode: 'agent' | 'rule';
  reply: string;
  actions: {
    kind: ActionResult['kind'];
    status: ActionResult['status'];
    ideaId: string | null;
    title: string | null;
    undoable: boolean;
    undone: boolean;
  }[];
  createdAt: Date;
}

export interface ComposerTurnResult {
  turn: ComposerTurnView;
  /** Ideas this message created, as the capture card shows them (Home's first reply). */
  captures: CaptureResult[];
}

/**
 * The composer agent (chunk 10f): every composer message, on Home and on an idea page, comes here.
 * With the Hub setting `composerAgent` on, one structured call reads the message in its chat and
 * proposes actions; code keeps only actions it can carry out (`readComposerPlan`) and carries each
 * out through the Hub's own services as the person: answer, capture, correct, pass, not sure,
 * skip, link. With the setting off (or past the daily cap, or on a failed call) the simple rule
 * runs instead. Every turn is logged; Undo reverses a created idea or a link.
 */
@Injectable()
export class ComposerAgentService {
  private readonly logger = LoggerService.getInstance(
    ComposerAgentService.name,
  );

  constructor(
    @Inject(COMPOSER_AGENT_STORE)
    private readonly store: ComposerAgentStorePort,
    @Inject(FRONT_DOOR_STORE) private readonly frontDoor: FrontDoorStorePort,
    private readonly captures: CaptureService,
    private readonly interviews: InterviewService,
    private readonly needsYou: NeedsYouService,
    private readonly toggles: FeatureToggleService,
    private readonly prompts: PromptSharedService,
    private readonly completion: LlmCompletionService,
    /** 12-17: Settings › Models (absent in older specs: today's model). */
    @Optional() private readonly models?: HubModelsService,
    /** 12-23: what the Hub's words mean (absent in older specs: the prompt alone). */
    @Optional() private readonly definitions?: HubDefinitionsService,
  ) {}

  async send(
    userId: number,
    input: {
      words: unknown;
      ideaId?: unknown;
      questionId?: unknown;
      source?: unknown;
    },
    now: Date = new Date(),
  ): Promise<ComposerTurnResult> {
    await this.assertHub(userId);
    const words = cleanWords(input.words);
    if (!words) throw new BadRequestException('Write or say something first.');
    const source = input.source === 'spoken' ? 'spoken' : 'typed';
    const ideaId = typeof input.ideaId === 'string' ? input.ideaId : null;
    const view = ideaId ? await this.interviews.view(userId, ideaId) : null;
    // The card waiting now is the one the box answers (the client's questionId may be stale).
    const questionId = view?.current?.id ?? null;

    const previous = await this.store.previousTurn(
      userId,
      ideaId,
      new Date(now.getTime() - COMPOSER_AGENT_LIMITS.PREVIOUS_WINDOW_MS),
    );
    const on =
      (await this.store.composerAgentOn()) &&
      (await this.store.agentCallsSince(userId, istDayStart(now))) <
        COMPOSER_AGENT_LIMITS.DAILY_CAP;

    let plan: ComposerPlan = {
      actions: simpleRule({ questionId }, words),
      reply: '',
      fromModel: false,
    };
    let model: string | null = null;
    let error: string | null = null;
    if (on) {
      try {
        const out = await this.plan(
          userId,
          words,
          ideaId,
          questionId,
          view,
          previous,
        );
        plan = out.plan;
        model = out.model;
      } catch (e) {
        error = (e as Error)?.message?.slice(0, 300) ?? 'failed';
        this.logger.warn(`[PRODUCT_HUB_COMPOSER_AGENT] ${error}`);
      }
    }

    const captures: CaptureResult[] = [];
    const results: ActionResult[] = [];
    for (const a of plan.actions) {
      results.push(
        await this.carryOut(userId, a, {
          ideaId,
          questionId,
          source,
          previous,
          captures,
        }),
      );
    }
    let reply = plan.reply;
    if (needsLine(reply, results)) reply = whatIDid(results);
    const failed = failedLine(results);
    if (failed) reply = reply ? `${reply} ${failed}` : failed;

    const id = await this.store.insertTurn({
      askerUserId: userId,
      ideaId,
      questionId,
      words,
      source,
      mode: on && !error && plan.fromModel ? 'agent' : 'rule',
      actions: results,
      reply: reply || null,
      model,
      error,
    });
    const turn = await this.store.turn(id);
    return { turn: this.viewOf(turn!), captures };
  }

  /** Whether composers send through the agent (the Hub setting), for the admin. */
  async agentOn(userId: number) {
    await this.assertHub(userId);
    return { on: await this.store.composerAgentOn() };
  }

  /** The asker's turns in one idea's chat, for the thread (oldest first). */
  async turns(userId: number, ideaId: string) {
    await this.assertHub(userId);
    const rows = await this.store.turnsForIdea(
      userId,
      ideaId,
      COMPOSER_AGENT_LIMITS.CONVERSATION_TURNS * 4,
    );
    return { turns: rows.map((r) => this.viewOf(r)) };
  }

  /** Undo one action of one turn: a created idea is put away, a link removed. */
  async undo(userId: number, turnId: string, index: number) {
    await this.assertHub(userId);
    const turn = await this.store.turn(turnId);
    if (!turn || turn.askerUserId !== userId)
      throw new NotFoundException(NOT_FOUND);
    const action = turn.actions[index];
    if (!action || !action.undoable || action.status !== 'done') {
      throw new BadRequestException("This one can't be undone here.");
    }
    if (!action.undoneAt) {
      await this.reverse(userId, turn, action);
      action.undoneAt = new Date().toISOString();
      await this.store.setActions(turn.id, turn.actions);
    }
    return { turn: this.viewOf(turn) };
  }

  // ── Asking the model ─────────────────────────────────────────────────────────

  private async plan(
    userId: number,
    words: string,
    ideaId: string | null,
    questionId: string | null,
    view: InterviewView | null,
    previous: ComposerTurnRow | null,
  ) {
    const L = COMPOSER_AGENT_LIMITS;
    const [others, people, idea] = await Promise.all([
      this.store.otherIdeas(userId, ideaId, L.OTHER_IDEAS),
      questionId
        ? this.needsYou
            .people(userId, questionId)
            .then((p) => p.people)
            .catch(() => [])
        : Promise.resolve([]),
      ideaId ? this.frontDoor.idea(ideaId, userId) : Promise.resolve(null),
    ]);
    const answered = (view?.history ?? []).filter(
      (q) => q.status === 'answered' && q.answer,
    );
    const conversation = [...answered]
      .reverse()
      .slice(-L.CONVERSATION_TURNS)
      .map((q) => `Hub asked [${q.id}]: ${q.text}\nThey answered: ${q.answer}`)
      .join('\n');
    const undoable = previous?.actions.some(
      (a) => a.status === 'done' && a.undoable && !a.undoneAt,
    );
    const ctx: ComposerPlanContext = {
      questionId,
      ideaId,
      answeredIds: new Set(answered.map((q) => q.id)),
      otherIdeaIds: new Set(others.map((o) => o.id)),
      peopleIds: new Set(people.map((p) => p.userId)),
      hasPrevious: !!undoable,
    };
    const template =
      (await this.prompts.getPromptByCode(PRODUCT_HUB_COMPOSER_AGENT.code)) ??
      '';
    const definitions = await this.definitions?.current('words');
    const rendered = renderPrompt(PRODUCT_HUB_COMPOSER_AGENT, template, {
      words,
      idea: idea ? `${idea.title}\n${idea.words.slice(0, 600)}` : '(none)',
      open_question: view?.current
        ? `[${view.current.id}] ${view.current.text}`
        : '(none)',
      conversation: conversation || '(none yet)',
      looked_up:
        (view?.research ?? [])
          .slice(0, L.LOOKED_UP)
          .map((r) => `- ${r.text} (${r.sourceLabel})`)
          .join('\n') || '(nothing)',
      other_ideas:
        others
          .map(
            (o) =>
              `[${o.id}] ${o.title}: ${o.words.slice(0, L.IDEA_SUMMARY_CHARS)}`,
          )
          .join('\n') || '(none)',
      people:
        people.map((p) => `[${p.userId}] ${p.name ?? 'Someone'}`).join('\n') ||
        '(none)',
      previous: previous ? describeTurn(previous) : '(none)',
    });
    const { model } = await pickHubModel(this.models, {
      taskId: PRODUCT_HUB_COMPOSER_AGENT_TASK_ID,
      role: 'drafter',
      promptCode: PRODUCT_HUB_COMPOSER_AGENT.code,
      backup: false,
    });
    const result = await this.completion.complete({
      taskId: PRODUCT_HUB_COMPOSER_AGENT_TASK_ID,
      task: LlmTask.PRODUCT_HUB_COMPOSER_AGENT,
      promptCode: PRODUCT_HUB_COMPOSER_AGENT.code,
      // 12-17: the prompt's model, else Settings › Models' drafter. No temperature is sent.
      model,
      system: withDefinitions(definitions?.text ?? null, rendered),
      prompt: 'Decide now.',
      usageMetadata: { definitions: definitions?.version ?? null },
      maxTokens: L.MAX_TOKENS,
      // 12-14: a short JSON plan; Gemini 3's default thinking can eat a 700-token cap.
      thinkingLevel: 'low',
      jsonMode: true,
      timeoutMs: L.TIMEOUT_MS,
    });
    return {
      plan: readComposerPlan(result.text, ctx, words),
      model: result.model,
    };
  }

  // ── Carrying out one action, as the person ──────────────────────────────────

  private async carryOut(
    userId: number,
    a: PlannedAction,
    c: {
      ideaId: string | null;
      questionId: string | null;
      source: string;
      previous: ComposerTurnRow | null;
      captures: CaptureResult[];
    },
  ): Promise<ActionResult> {
    const base: ActionResult = {
      kind: a.kind,
      target: a.target,
      text: a.text,
      status: 'done',
      undoable: COMPOSER_UNDOABLE.has(a.kind),
      undoneAt: null,
    };
    try {
      switch (a.kind) {
        case 'answer':
          await this.interviews.answer(userId, c.ideaId!, a.target, a.text);
          break;
        case 'not_sure':
          await this.interviews.notSure(userId, c.ideaId!, a.target, a.text);
          break;
        case 'skip':
          await this.interviews.skip(userId, c.ideaId!, a.target);
          break;
        case 'question_back':
          break;
        case 'correction':
          await this.interviews.correct(userId, c.ideaId!, a.target, a.text);
          break;
        case 'pass': {
          await this.needsYou.pass(
            userId,
            c.questionId!,
            Number(a.target),
            null,
          );
          const people = await this.needsYou
            .people(userId, c.questionId!)
            .then((p) => p.people)
            .catch(() => []);
          base.name =
            people.find((p) => p.userId === Number(a.target))?.name ??
            undefined;
          break;
        }
        case 'new_idea': {
          const out = await this.captures.capture(userId, {
            words: a.text,
            source: c.source,
          });
          c.captures.push(out);
          base.ideaId = out.idea.id;
          base.title = out.idea.title;
          break;
        }
        case 'same_as': {
          await this.captures.link(userId, c.ideaId!, a.target);
          const other = await this.frontDoor.idea(a.target, userId);
          base.ideaId = a.target;
          base.title = other?.title;
          break;
        }
        case 'undo_previous': {
          const prev = c.previous;
          if (!prev) throw new Error('nothing to undo');
          for (const p of prev.actions) {
            if (p.status === 'done' && p.undoable && !p.undoneAt) {
              await this.reverse(userId, prev, p);
              p.undoneAt = new Date().toISOString();
            }
          }
          await this.store.setActions(prev.id, prev.actions);
          break;
        }
      }
      return base;
    } catch (e) {
      this.logger.warn(
        `[PRODUCT_HUB_COMPOSER_AGENT] ${a.kind} failed: ${(e as Error)?.message}`,
      );
      return {
        ...base,
        status: 'failed',
        undoable: false,
        error: (e as Error)?.message?.slice(0, 200),
      };
    }
  }

  private async reverse(
    userId: number,
    turn: ComposerTurnRow,
    action: ActionResult,
  ) {
    if (action.kind === 'new_idea' && action.ideaId) {
      // Back to Not started (it may have started its interview), then put away.
      await this.captures.keepAsNote(userId, action.ideaId);
      await this.frontDoor.archiveCapture(action.ideaId, userId);
      return;
    }
    if (action.kind === 'same_as' && turn.ideaId && action.ideaId) {
      await this.captures.unlink(userId, turn.ideaId, action.ideaId);
      return;
    }
    throw new BadRequestException("This one can't be undone here.");
  }

  private viewOf(r: ComposerTurnRow): ComposerTurnView {
    return {
      id: r.id,
      ideaId: r.ideaId,
      words: r.words,
      mode: r.mode,
      reply: r.reply ?? '',
      actions: (r.actions ?? []).map((a) => ({
        kind: a.kind,
        status: a.status,
        ideaId: a.ideaId ?? null,
        title: a.title ?? null,
        undoable: a.undoable && a.status === 'done',
        undone: !!a.undoneAt,
      })),
      createdAt: r.createdAt,
    };
  }

  private async assertHub(userId: number): Promise<void> {
    const ok = await this.toggles
      .hasToggle(userId, FeatureToggleKey.PRODUCT_HUB)
      .catch(() => false);
    if (!ok) throw new ForbiddenException();
  }
}

/** The previous turn, in plain words, so "no, that was a new idea" has something to point at. */
function describeTurn(t: ComposerTurnRow): string {
  const parts = t.actions
    .filter((a) => a.status === 'done' && !a.undoneAt)
    .map((a) => {
      switch (a.kind) {
        case 'answer':
          return `saved "${a.text.slice(0, 120)}" as their answer`;
        case 'new_idea':
          return `started "${a.title ?? a.text.slice(0, 60)}" as its own idea`;
        case 'same_as':
          return `linked this idea to "${a.title ?? 'another idea'}"`;
        case 'correction':
          return 'updated an earlier answer';
        default:
          return a.kind.replace('_', ' ');
      }
    });
  return parts.length ? `The Hub ${parts.join(', and ')}.` : '(none)';
}
