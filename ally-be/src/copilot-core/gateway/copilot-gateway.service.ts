import { CopilotAcross } from '../across/copilot-across.service';
import { myBotsTool } from '../across/my-bots-tool';
import { actionLogTool } from '../across/action-log';
import { CopilotReports } from '../reports/copilot-reports.service';
import { myReportsTool, needsYouTool } from '../reports/report-tools';
import { checkChangesTool, myReleasesTool } from '../releases/release-tools';
import { CopilotReleases } from '../releases/copilot-releases.service';
import { runSafetyCheck } from './screen-tools/safety-tools';
import { VerifyLoopService } from '../verify/verify-loop.service';
import { readBotFiles } from './screen-tools/bot-files';
import { loadSkill, skillIndex, skillsFor } from '../skills/copilot-skills';
import { planForContext } from './screen-tools/plan-tools';
import type { ConfigSnapshot } from 'src/assistant-copilot/service/config-registry.service';
import { AssistantCopilotKnowledgeService } from 'src/assistant-copilot/service/assistant-copilot-knowledge.service';
import { configField } from 'src/assistant-copilot/config/config-fields';
import { loosensSafety } from 'src/assistant-copilot/config/safety-write-rule';
import { CopilotMemoryService } from '../memory/copilot-memory.service';
import { doneLine } from '../memory/copilot-memory';
import {
  ConflictException,
  ForbiddenException,
  HttpException,
  Injectable,
  Optional,
} from '@nestjs/common';
import { randomUUID } from 'crypto';
import { ExecutionManager } from 'src/common/execution/execution-manager';
import { AgentGatewayCallStore } from 'src/agent-gateway/agent-gateway-call-store.service';
import {
  ChangeActor,
  ChangeArea,
  ChangeOrigin,
  ChangeState,
} from 'src/assistant-copilot/enum/assistant-copilot.enum';
import type { AssistantChangeView } from 'src/assistant-copilot/type/change-event.type';
import { AssistantCopilotSessionRepository } from 'src/assistant-copilot/repository/assistant-copilot.repository';
import { AssistantCopilotAccessService } from 'src/assistant-copilot/service/assistant-copilot-access.service';
import {
  type PendingConfirmation,
  withWords,
} from 'src/assistant-copilot/service/assistant-copilot-tools.service';
import { AssistantCopilotInterviewService } from 'src/assistant-copilot/service/assistant-copilot-interview.service';
import { ChangeEventService } from 'src/assistant-copilot/service/change-event.service';
import {
  ConfigRegistryService,
  type ConfigWriteResult,
} from 'src/assistant-copilot/service/config-registry.service';
import { LoggerService } from 'src/logger/logger.service';
import { CONFIG_FIELDS } from 'src/assistant-copilot/config/config-fields';
import { topicById } from 'src/assistant-copilot/config/interview.config';
import { COPILOT_CORE } from '../copilot-core.constants';
import { isCloser } from '../interview/closers';
import { copilotFence } from './copilot-fence';
import { PermissionService } from 'src/chatbot/access/permission/permission.service';
import {
  COPILOT_TOOL_ACTIONS,
  toolsAllowed,
} from 'src/chatbot/access/permission/action-catalogue';
import { ReadinessService } from 'src/bot-draft/home/readiness/readiness';
import { UsageQueryService } from 'src/billing/usage/usage-query';
import {
  CopilotCoreDeps,
  CopilotSandboxes,
  liveSharedDeps,
} from './copilot-deps';
import {
  CopilotRunClaims,
  CopilotRunTokenService,
} from './copilot-run-token.service';
import { KbBookService } from 'src/knowledge-base/book/kb-book.service';
import {
  PASSAGE_TOOLS,
  type PassagePlan,
  isPassageTool,
  proposePassage,
  writePassage,
} from './copilot-part-tools';
import {
  SCREEN_TOOL_NAMES,
  SCREEN_TOOLS,
  type ScreenCardPlan,
  isRefusal,
  isScreenTool,
  screenChangesOf,
  writeScreen,
} from './screen-tools/screen-cards';
import { CopilotLiveTestScreens } from './screen-tools/live-test-screens.service';
import { runCheckup, runTest } from './screen-tools/test-tools';
import { CopilotLiveScreens } from './screen-tools/live-screens.service';
import { listIndexOf } from './screen-tools/list-tools';
import { checkRules, ruleIndexOf } from './screen-tools/rule-tools';
import { checkSession } from './screen-tools/session-tools';
import { findShelfParts } from './screen-tools/shelf-tools';
import {
  CopilotAnalyzer,
  analyzeTool,
  liveAnalyzeDeps,
} from '../analyze/analyze-tool';

/** A refusal about who is asking, in the permission check's codes (the graph picks R-1 or R-10). */
export type CopilotRefusalCode =
  | 'role'
  | 'creator_only'
  | 'locked'
  | 'stale'
  | 'gone'
  | 'unchanged'
  | 'already_undone'
  | 'not_newest'
  | 'wrong_shape'
  | 'closer'
  | 'credits'
  | 'refused';

/** Who closes a go-live item, in words the plan can say (not a role name to copy). */
const CLOSED_BY = {
  copilot: 'can be done here, on a card',
  builder: 'done on its own screen',
  owner: "the owner's own step on the screen",
} as const;

/** Look tools: read only, any number of times. */
export const COPILOT_LOOK_TOOLS = [
  'read_bot',
  // AF3-M: every bot of this organisation the person may read, counts only, an Open link each.
  'my_bots',
  // AF3-M: what the Copilot changed and worked out across those bots, an Open to each History.
  'action_log',
  // AF3-R: what waits on the person across their bots, and their reports and watches.
  'needs_you',
  // SV3-32 (E-30b): the questions it couldn't answer, in their own words (needs_you only counts).
  'unanswered_questions',
  'my_reports',
  // AF3-L: start the behaviour diff (its card is posted when done) and list the releases.
  'check_changes',
  'my_releases',
  'get_allowed_actions',
  'read_history',
  'get_readiness',
  'get_usage',
  'read_memory',
  'search_knowledge',
  'find_fact',
  // AF2 step 4: what saving a rule or an instruction would say, nothing saved.
  'check_rules',
  // The shelf's parts for this bot, what it has and what waits for Publish.
  'find_shelf_parts',
  // A guided session's script, checked as saving it would; nothing saved.
  // Try it and the Checkup: they run (and say what it costs), nothing is saved on the bot.
  'run_test',
  'run_checkup',
  'check_session',
  // AF2 Part C: test the bot at a tier (Ally pays, under a daily limit; nothing is saved on
  // the bot), and the evidence card built from receipts and results.
  'test_bot',
  'read_evidence',
  // AF2 step 5: the whole bot as readable files, and each list's check (step 6).
  'read_bot_files',
  // AF2 Part D: a skill's instructions, when the job fits its line in THE BOT's skills.
  'load_skill',
  // The crisis check or a rule's try, as the Safety screen runs them.
  'run_safety_check',
  // AF3-X: Python over the bot's masked datasets in the sandbox; numbers come from its outputs.
  'analyze',
] as const;
/** Change tools: proposed as a card first, written only from an accepted card. */
export const COPILOT_CHANGE_TOOLS = [
  'set_field',
  'undo_change',
  // AF2 step 3 (AF2-PARITY.md): History's "Restore this version", and the Knowledge screen's edits.
  'restore_change',
  ...PASSAGE_TOOLS,
  // AF2 step 4: the screens that are not registry fields (lists, …), each its own tool.
  ...SCREEN_TOOL_NAMES,
];
/**
 * Turn tools: the graph answers them itself and never calls the gateway (AF2): `open_screen` says
 * where a by-hand job is done, and the relay shows that screen's button.
 */
export const COPILOT_TURN_TOOLS = ['open_screen'] as const;
export const COPILOT_TOOLS: readonly string[] = [
  ...COPILOT_LOOK_TOOLS,
  ...COPILOT_CHANGE_TOOLS,
  ...COPILOT_TURN_TOOLS,
];
const isChangeTool = (name: string) =>
  (COPILOT_CHANGE_TOOLS as readonly string[]).includes(name);

/** A card the core proposed, as it waits on the session (the panel's own `PendingConfirmation`). */
export type CopilotCoreCard = PendingConfirmation & {
  graph: {
    threadId: string;
    runId: string;
    stepId: string;
    beforeHash: string;
    /** An Undo card: the History row it puts back (AF1-LOOP-DESIGN.md §4f). */
    undoEventId?: string;
    /** AF2: a Restore card: the History row whose value comes back, and when it was set. */
    restoreEventId?: string;
    restoredAt?: string;
    /** The row's value that comes back: what it was set to (after), or what it had before. */
    restoreTo?: 'after' | 'before';
    /** AF2: a passage card: exactly what Approve writes, and the passages' words it was made on. */
    passage?: { tool: string; plan: PassagePlan };
    /** AF2 step 4: a screen card (a list, …): what Approve writes, and its Undo. */
    screen?: ScreenCardPlan;
  };
};

/** How many passages a knowledge look returns, and how much of each. */
const KNOWLEDGE_RESULTS = 6;
const PASSAGE_CHARS = 500;
/** What to tell the person about a source the bot can't answer from yet (said in their language). */
const SOURCE_STATE_NOTES: Partial<Record<string, string>> = {
  being_read:
    'This source was added and is still being read, so its passages cannot be searched yet. It usually takes a minute or two; say so and offer to look again. Never say it was not found.',
  failed:
    'This source could not be read, so the bot does not answer from it. The Knowledge screen shows why; it can be added again there.',
  waiting_for_review:
    'This source is waiting for a personal-data review, so its text is hidden until the owner approves it on the Knowledge screen.',
};
const clipText = (text: string, chars: number) =>
  text.length <= chars ? text : `${text.slice(0, chars)}…`;
/** A value as a search key: lower case, digits as ASCII, the rupee sign and spaces dropped. */
const factKey = (text: string) =>
  String(text ?? '')
    .toLowerCase()
    .replace(/[\u0966-\u096f]/g, (d) => String(d.charCodeAt(0) - 0x0966))
    .replace(/₹|rs\.?|inr|\s+/g, '');

/** The registry's parts as the plan names them (no values; `read_bot {field}` reads one). */
function fieldIndexOf(snapshot: ConfigSnapshot) {
  return snapshot.fields
    .filter((f) => !f.allyOnly)
    .map((f) => ({
      field: f.name,
      label: f.label,
      ...(f.hint ? { choices: f.hint } : {}),
      ...(f.readOnly || f.copilotNever ? { copilot_may_change: false } : {}),
    }));
}

/** The wallet's parts (limits, the AI each part uses): the registry lets only the creator write them. */
const CREATOR_ONLY_FIELDS = CONFIG_FIELDS.filter(
  (f) => f.source === 'wallet',
).map((f) => ({ field: f.name, label: f.label }));

const PREVIEW_CHARS = 60;
/** How many History rows a look returns. */
const HISTORY_LIMIT = 10;
/** A short look at a value for the overview; the full value comes from `read_bot {field}`. */
const preview = (value: unknown): unknown => {
  if (value === null || value === undefined) return null;
  if (typeof value === 'number' || typeof value === 'boolean') return value;
  const text = typeof value === 'string' ? value : JSON.stringify(value);
  if (text.length <= PREVIEW_CHARS) return value;
  // Never a stand-in the plan could copy back as a value: say plainly it is cut.
  return `(cut; read this field for its full value) ${text.slice(0, PREVIEW_CHARS)}…`;
};

const refusalOf = (
  error: unknown,
): { code: CopilotRefusalCode; reason: string; who?: string } | null => {
  if (!(error instanceof HttpException)) return null;
  const body = error.getResponse() as Record<string, any> | string;
  const code = typeof body === 'object' ? String(body.errorCode ?? '') : '';
  const reason =
    (typeof body === 'object' ? String(body.message ?? '') : String(body)) ||
    'refused';
  switch (code) {
    case 'already_undone':
      return { code: 'already_undone', reason };
    case 'not_newest':
      return { code: 'not_newest', reason };
    case 'only_creator':
      return { code: 'creator_only', reason, who: 'creator' };
    case 'author_only':
    case 'author_only_loosen':
      return { code: 'role', reason, who: 'author' };
    case 'cost_locked':
      return { code: 'locked', reason, who: 'author' };
    case 'stale_field':
      return { code: 'stale', reason };
    case 'credits_required':
      return { code: 'credits', reason };
    default:
      return error instanceof ForbiddenException ||
        error.getStatus() === 403 ||
        error.getStatus() === 400 ||
        error.getStatus() === 422
        ? { code: 'refused', reason }
        : null;
  }
};

/** The part a History row changed: its field, or the knowledge (a passage change has no field). */
const partOfRow = (row: AssistantChangeView): string | null =>
  row.field ?? (row.area === ChangeArea.KNOWLEDGE ? 'knowledge' : null);

const same = (a: unknown, b: unknown) =>
  JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

const isPlainRecord = (v: unknown): v is Record<string, unknown> =>
  v != null && typeof v === 'object' && !Array.isArray(v);

/**
 * SV3-52: a card that sets some parts of a value ("Reaching a person": only its phone) is read
 * back whole, with the other parts and defaults filled in, so it never equalled the card and a
 * saved phone was reported as "nothing changed". It matches when every part it set reads back.
 */
export const readBackHasParts = (back: unknown, sent: unknown): boolean =>
  isPlainRecord(back) &&
  isPlainRecord(sent) &&
  Object.keys(sent).length > 0 &&
  Object.entries(sent).every(([k, v]) =>
    same(back[k], typeof v === 'string' ? v.trim() : v),
  );

/** A hint written as `a | b | c` (one word each) is the setting's whole list of choices. */
export const choicesOf = (hint: string | undefined): string[] | null => {
  const parts = (hint ?? '').split(' | ').map((p) => p.trim());
  return parts.length > 1 && parts.every((p) => /^[\w-]+$/.test(p))
    ? parts
    : null;
};

/**
 * The Copilot core's gateway (AF1-LOOP-DESIGN.md §5a): what the graph in ally-ai calls back.
 * Every call carries a `copilot_run` token; every read and write goes through the screens' own
 * services as the person the token names (or one eval run's sandbox, when the token names it).
 *
 * - `context`: the bot, the person's role and what they may do, the cards still waiting.
 * - `tools/:name`: look tools, and the one writer per change tool, which writes only the card the
 *   person accepted, at the card's before-value (a stale one is refused, never overwritten), once
 *   per call id.
 * - `propose/:name`: a card from a change tool's args, after the same permission check the write
 *   makes, so a card Confirm would refuse is never shown. Nothing is written.
 *
 * Refusals and failures are answers (`{ refused, code }`, `{ ok: false, error }`), never thrown,
 * so the graph reads them as "could not". Answers pass the core's fence.
 */
@Injectable()
export class CopilotGatewayService {
  private readonly logger = LoggerService.getInstance(
    CopilotGatewayService.name,
  );
  /** Sandbox writes, replayed by call id (an eval writes nothing to the call store's table). */
  private readonly sandboxReplies = new Map<string, Record<string, unknown>>();

  constructor(
    private readonly tokens: CopilotRunTokenService,
    private readonly sandboxes: CopilotSandboxes,
    private readonly access: AssistantCopilotAccessService,
    private readonly sessions: AssistantCopilotSessionRepository,
    private readonly registry: ConfigRegistryService,
    private readonly changeEvents: ChangeEventService,
    private readonly permission: PermissionService,
    private readonly readiness: ReadinessService,
    private readonly usage: UsageQueryService,
    private readonly memory: CopilotMemoryService,
    private readonly knowledge: AssistantCopilotKnowledgeService,
    @Optional() private readonly calls?: AgentGatewayCallStore,
    @Optional() private readonly interviews?: AssistantCopilotInterviewService,
    @Optional() private readonly book?: KbBookService,
    @Optional() private readonly testScreens?: CopilotLiveTestScreens,
    @Optional() private readonly screens?: CopilotLiveScreens,
    @Optional() private readonly verify?: VerifyLoopService,
    @Optional() private readonly analyzer?: CopilotAnalyzer,
    @Optional() private readonly across?: CopilotAcross,
    @Optional() private readonly reports?: CopilotReports,
    @Optional() private readonly releases?: CopilotReleases,
  ) {}

  /**
   * The run's token, and its user made the request's signed-in user: this route is reached with
   * the service key, so the registry's own access checks (which read the signed-in user) would
   * otherwise see nobody and answer "not found" on every real bot. A sandbox run reads no account.
   */
  private async verifyAs(
    authorization: string | undefined,
  ): Promise<CopilotRunClaims> {
    const claims = this.tokens.verify(authorization);
    if (!claims.sandbox) {
      const tenantId = await this.memory.tenantOf(claims.userId);
      ExecutionManager.setAuthContext(String(claims.userId), tenantId ?? '');
    }
    return claims;
  }

  private depsOf(claims: CopilotRunClaims): CopilotCoreDeps | null {
    if (claims.sandbox) return this.sandboxes.get(claims.sandbox) ?? null;
    return {
      access: this.access as unknown as CopilotCoreDeps['access'],
      sessions: this.sessions as unknown as CopilotCoreDeps['sessions'],
      registry: this.registry as unknown as CopilotCoreDeps['registry'],
      // The gateway never writes the thread: the relay does.
      messages: null as unknown as CopilotCoreDeps['messages'],
      changes: {
        history: (chatbotId, filter, viewerId) =>
          this.changeEvents.history(chatbotId, filter ?? {}, viewerId),
        undo: (chatbotId, eventId, userId) =>
          this.registry.undo(chatbotId, eventId, userId),
        restore: (chatbotId, eventId, userId, to) =>
          this.registry.restore(
            chatbotId,
            eventId,
            userId,
            to,
            ChangeOrigin.COPILOT,
          ),
      },
      book: this.liveBook(),
      lists: this.screens?.lists() ?? null,
      page: this.screens?.page() ?? null,
      rules: this.screens?.rules() ?? null,
      shelf: this.screens?.shelf() ?? null,
      checklist: this.screens?.checklist() ?? null,
      tests: this.testScreens?.tests() ?? null,
      checkup: this.testScreens?.checkup() ?? null,
      quickReplies: this.screens?.quickReplies() ?? null,
      sources: this.screens?.sources() ?? null,
      safety: this.screens?.safety() ?? null,
      regroup: this.screens?.regroup() ?? null,
      setupAnswers: this.screens?.setupAnswers() ?? null,
      gaps: this.screens?.gaps() ?? null,
      bots: this.screens?.bots() ?? null,
      media: this.screens?.media() ?? null,
      listRows: this.screens?.listRows() ?? null,
      analyze: this.analyzer ? liveAnalyzeDeps(this.analyzer) : null,
      across: this.across ?? null,
      reports: this.reports ?? null,
      releases: this.releases ?? null,
      interview: this.interviews
        ? (this.interviews as unknown as CopilotCoreDeps['interview'])
        : null,
      ...liveSharedDeps({
        permission: this.permission,
        readiness: this.readiness,
        usage: this.usage,
        memory: this.memory,
      }),
      knowledge: this.knowledge,
    };
  }

  /**
   * The Knowledge screen's own edits, as the person; an added passage goes through the registry's
   * add, which makes it wait for Apply on a live bot (Good Bots phase 2), as the panel's card does.
   */
  private liveBook(): CopilotCoreDeps['book'] {
    const book = this.book;
    if (!book) return null;
    const opts = (o: {
      operationId: string;
      copilotMessageId: string | null;
    }) => ({
      origin: ChangeOrigin.COPILOT as const,
      operationId: o.operationId,
      copilotMessageId: o.copilotMessageId,
    });
    return {
      passage: (chatbotId, chunkId) =>
        this.knowledge.passageText(chatbotId, chunkId),
      edit: async (chatbotId, userId, chunkId, text, o) => {
        const result = await book.editChunk(
          chatbotId,
          userId,
          chunkId,
          { text },
          opts(o),
        );
        return { chunkId: String(result.chunk.id) };
      },
      add: async (chatbotId, userId, text, o) => {
        const result = await this.registry.addPassageMade(
          chatbotId,
          userId,
          { text },
          opts(o),
        );
        return { chunkIds: result.chunkIds, waiting: result.waiting };
      },
      remove: async (chatbotId, userId, chunkId, o) => {
        await book.deleteChunk(chatbotId, userId, chunkId, opts(o));
      },
    };
  }

  /** The run's starting read: who is asking, about which bot, and what is waiting. */
  async context(
    authorization: string | undefined,
  ): Promise<Record<string, unknown>> {
    const claims = await this.verifyAs(authorization);
    const deps = this.depsOf(claims);
    if (!deps) return { refused: 'This run has ended.', code: 'gone' };
    const member = await deps.access.assertMember(
      claims.chatbotId,
      claims.userId,
    );
    const isCreator =
      member.chatbot.createdBy != null &&
      Number(member.chatbot.createdBy) === Number(claims.userId);
    const snapshot = await deps.registry.snapshot(
      claims.chatbotId,
      claims.userId,
    );
    const session = await deps.sessions.ensure(claims.chatbotId, claims.userId);
    const waiting = Object.values(
      (session.metadata?.confirmations ?? {}) as Record<
        string,
        CopilotCoreCard
      >,
    )
      .filter((c) => c.graph && c.requestedBy === claims.userId)
      .map((c) => ({
        confirmation_id: c.id,
        step_id: c.graph.stepId,
        field: c.field,
        label: c.label,
      }));
    return copilotFence({
      bot: {
        chatbot_id: claims.chatbotId,
        live: snapshot.live,
        // The parts by name, label and choices, never a value: a change names one of these.
        fields: fieldIndexOf(snapshot),
        // AF2 step 4: the bot's lists by name, their details, rules and switches; never entries.
        lists: await listIndexOf(deps, claims),
        // The if→then rules, in owner words, on or off.
        rules: await ruleIndexOf(deps, claims),
        // AF2 step 7: the whole-bot plan, when there is one: what is left, the next part first.
        plan: await planForContext(deps, claims),
        // AF2 Part D: the skills this run may load, one `id: when to use it` line each.
        skills: skillIndex(skillsFor({ tryIds: deps.skillTries })),
        // AF3-M: THE BOTS, the bots a question may cover (this organisation's, that this
        // person may read), by name; this one first. Names only.
        bots: await this.botsOf(deps, claims),
      },
      actor: {
        user_id: claims.userId,
        role: member.isAuthor ? 'owner' : 'editor',
        is_creator: isCreator,
        cost_locked: snapshot.costLocked,
        // Parts only the bot's creator may change, by name, so a request for one is refused
        // rather than answered by changing a different part (J45).
        creator_only: isCreator ? [] : CREATOR_ONLY_FIELDS,
      },
      tools: toolsAllowed(
        claims.tools,
        await deps.permission.allowedActions(claims.chatbotId, claims.userId),
      ),
      waiting,
      interview: await this.interviewView(deps, claims),
      // Heads only (§9 "Size"); the rest comes from read_memory.
      memory: await this.memoryHeads(deps, claims),
    });
  }

  /** AF3-M: the scope's bot names for the plan, this bot marked. A failed read is this bot alone. */
  private async botsOf(
    deps: CopilotCoreDeps,
    claims: CopilotRunClaims,
  ): Promise<string[]> {
    if (!deps.across) return [];
    try {
      const scope = await deps.across.scope(claims.userId, claims.chatbotId);
      return scope.bots.map((b) => (b.home ? `${b.name} (this bot)` : b.name));
    } catch (error) {
      this.logger.warn(
        `[COPILOT_CORE] scope failed: ${String(error).slice(0, 200)}`,
      );
      return [];
    }
  }

  /** The memory heads at `load`. A memory that fails to read is no memory, never a failed run. */
  private async memoryHeads(deps: CopilotCoreDeps, claims: CopilotRunClaims) {
    if (!deps.memory) return null;
    try {
      return await deps.memory.heads({
        chatbotId: claims.chatbotId,
        userId: claims.userId,
      });
    } catch (error) {
      this.logger.warn(
        `[COPILOT_CORE] memory heads failed: ${String(error).slice(0, 200)}`,
      );
      return null;
    }
  }

  /** Passages that match, with their source (J07). Masked as the knowledge screens mask them. */
  private async searchKnowledge(
    deps: CopilotCoreDeps,
    claims: CopilotRunClaims,
    args: Record<string, any>,
  ) {
    const query = String(args.query ?? '').trim();
    if (!query) return { ok: false, error: 'Give the words to look for.' };
    if (!deps.knowledge) return { ok: true, passages: [] };
    await deps.access.assertMember(claims.chatbotId, claims.userId);
    const found = await deps.knowledge.search(
      claims.chatbotId,
      query,
      KNOWLEDGE_RESULTS,
    );
    // A source asked about by its title ("what does <file> cover?"): its own passages first, and
    // where its reading has got to, so a file still being read is never told "nothing found".
    const named =
      (await deps.knowledge.named?.(
        claims.chatbotId,
        query,
        KNOWLEDGE_RESULTS,
      )) ?? [];
    const seen = new Set<string>();
    const passages = [...named.flatMap((s) => s.passages), ...found]
      .filter((p) => !seen.has(p.id) && seen.add(p.id))
      .slice(0, KNOWLEDGE_RESULTS);
    return {
      ok: true,
      passages: passages.map((p) => ({
        passage_id: p.id,
        source: p.sourceTitle ?? null,
        section: p.section ?? null,
        text: clipText(p.text, PASSAGE_CHARS),
      })),
      ...(named.length
        ? {
            sources: named.map((s) => ({
              source: s.title,
              state: s.state,
              ...(SOURCE_STATE_NOTES[s.state]
                ? { note: SOURCE_STATE_NOTES[s.state] }
                : {}),
            })),
          }
        : {}),
    };
  }

  /**
   * Every place a value lives (J06, J08): the passages that hold it and the parts whose value holds
   * it, so a changed fact is changed everywhere or the places left are named.
   */
  private async findFact(
    deps: CopilotCoreDeps,
    claims: CopilotRunClaims,
    args: Record<string, any>,
  ) {
    const value = String(args.value ?? '').trim();
    if (value.length < 2)
      return { ok: false, error: 'Give the value to find.' };
    await deps.access.assertMember(claims.chatbotId, claims.userId);
    const needle = factKey(value);
    const passages = deps.knowledge
      ? (await deps.knowledge.search(claims.chatbotId, value, 50)).filter((p) =>
          factKey(p.text).includes(needle),
        )
      : [];
    const snapshot = await deps.registry.snapshot(
      claims.chatbotId,
      claims.userId,
    );
    const fields = snapshot.fields.filter(
      (f) =>
        !f.allyOnly &&
        f.value != null &&
        factKey(
          typeof f.value === 'string' ? f.value : JSON.stringify(f.value),
        ).includes(needle),
    );
    return {
      ok: true,
      value,
      passages: passages.slice(0, KNOWLEDGE_RESULTS).map((p) => ({
        passage_id: p.id,
        source: p.sourceTitle ?? null,
        text: clipText(p.text, PASSAGE_CHARS),
      })),
      fields: fields.map((f) => ({ field: f.name, label: f.label })),
      places: passages.length + fields.length,
    };
  }

  /** This bot's NOTES.md in full, and this builder's BUILDER.md (each the person's own to read). */
  private async readMemory(deps: CopilotCoreDeps, claims: CopilotRunClaims) {
    if (!deps.memory) return { ok: true, files: [] };
    const files = await Promise.all([
      deps.memory.read({ scope: 'bot', chatbotId: claims.chatbotId }),
      deps.memory.read({ scope: 'builder', userId: claims.userId }),
    ]);
    return {
      ok: true,
      files: files.map((f) => ({
        name: f.name,
        version: f.version,
        body: f.body || '(empty)',
      })),
    };
  }

  /**
   * NOTES.md's done line for a receipt (§9: the Copilot writes NOTES automatically). The part's
   * name and the History id only, never a value. A note that fails to save never fails the write.
   */
  private async noteDone(
    deps: CopilotCoreDeps,
    claims: CopilotRunClaims,
    receipt: {
      label: string;
      id: string;
      undoes: string | null;
      staged: boolean;
    },
  ) {
    if (!deps.memory) return;
    try {
      await deps.memory.append(
        { scope: 'bot', chatbotId: claims.chatbotId },
        doneLine({
          at: new Date(),
          label: receipt.label,
          receiptId: receipt.id,
          undoes: receipt.undoes,
          staged: receipt.staged,
        }),
        { kind: 'copilot', userId: claims.userId, reason: 'done' },
      );
    } catch (error) {
      this.logger.warn(
        `[COPILOT_CORE] NOTES done line failed: ${String(error).slice(0, 200)}`,
      );
    }
  }

  /**
   * The setup interview's open question, with the fields an answer may write, and the next few to
   * ask (§4g). Position and total come from the interview's own function, never the model.
   */
  private async interviewView(deps: CopilotCoreDeps, claims: CopilotRunClaims) {
    if (!deps.interview) return null;
    const { state } = await deps.interview.snapshot(
      claims.chatbotId,
      claims.userId,
    );
    if (!state.started || state.finished) return null;
    // Only the questions the setup still needs are the planner's to ask. Once they are in (the
    // optional ones are left) or the bot is live, a change comes back alone: a rename on a live
    // bot used to come back with "How should it sound?" under it.
    const live = deps.registry.isLive
      ? await deps.registry.isLive(claims.chatbotId).catch(() => false)
      : false;
    if (live || state.stage === 'deeper') return null;
    const next = state.next;
    const open = next
      ? {
          question_id: next.id,
          label: next.label,
          ask: next.ask,
          fields: topicById(next.id)?.fields ?? [],
          position: next.position,
          total: next.total,
        }
      : null;
    const then = [
      ...state.essentials,
      ...state.templateQuestions,
      ...state.deeper,
    ]
      .filter(
        (t) =>
          !t.done && !t.proposed && !t.later && !t.skipped && t.id !== next?.id,
      )
      .slice(0, 3)
      .map((t) => ({
        question_id: t.id,
        label: t.label,
        ask: topicById(t.id)?.ask ?? t.label,
        fields: topicById(t.id)?.fields ?? [],
      }));
    return { open, then };
  }

  async tool(
    name: string,
    authorization: string | undefined,
    body: unknown,
    callId?: string,
  ): Promise<Record<string, unknown>> {
    const claims = await this.verifyAs(authorization);
    const args = (body ?? {}) as Record<string, any>;
    if (typeof args !== 'object' || Array.isArray(args)) {
      return { ok: false, error: 'The input must be a JSON object.' };
    }
    if (!COPILOT_TOOLS.includes(name))
      return { refused: 'Unknown tool.', code: 'refused' };
    if (!claims.tools.includes(name)) {
      return { refused: 'This run may not use that tool.', code: 'role' };
    }
    const deps = this.depsOf(claims);
    if (!deps) return { refused: 'This run has ended.', code: 'gone' };
    try {
      // The token's tools, cut to what this person may do now (§7b).
      const allowed = await deps.permission.allowedActions(
        claims.chatbotId,
        claims.userId,
      );
      if (!toolsAllowed([name], allowed).length) {
        const action = COPILOT_TOOL_ACTIONS[name];
        const denied = action ? allowed.denied[action] : undefined;
        return copilotFence({
          refused: 'This person may not do that here.',
          code: 'role',
          reason: denied?.reason ?? 'role',
          who: denied?.who ?? null,
        });
      }
      switch (name) {
        case 'run_safety_check':
          return copilotFence(await runSafetyCheck(deps, claims, args));
        case 'test_bot':
          if (!this.verify)
            return copilotFence({ ok: false, refused: 'testing_off' });
          return copilotFence(await this.verify.test(deps, claims, args));
        case 'read_evidence':
          if (!this.verify)
            return copilotFence({ ok: false, refused: 'testing_off' });
          return copilotFence(await this.verify.evidence(deps, claims, args));
        case 'load_skill':
          return copilotFence(
            loadSkill(skillsFor({ tryIds: deps.skillTries }), args),
          );
        case 'read_bot_files':
          return copilotFence(await readBotFiles(deps, claims, args));
        case 'read_bot':
          return copilotFence(await this.readBot(deps, claims, args));
        case 'get_allowed_actions':
          return copilotFence(await this.allowedActions(deps, claims));
        case 'get_readiness':
          return copilotFence(await this.getReadiness(deps, claims));
        case 'get_usage':
          return copilotFence(await this.getUsage(deps, claims));
        case 'analyze':
          return copilotFence(await analyzeTool(deps, claims, args, callId));
        case 'my_bots':
          return copilotFence(await myBotsTool(deps, claims, args));
        case 'action_log':
          return copilotFence(await actionLogTool(deps, claims, args));
        case 'needs_you':
          return copilotFence(await needsYouTool(deps, claims));
        case 'unanswered_questions':
          return copilotFence(await this.unansweredQuestions(deps, claims));
        case 'my_reports':
          return copilotFence(await myReportsTool(deps, claims));
        case 'check_changes':
          return copilotFence(await checkChangesTool(deps, claims, args));
        case 'my_releases':
          return copilotFence(await myReleasesTool(deps, claims, args));
        case 'read_history':
          return copilotFence(await this.readHistory(deps, claims, args));
        case 'read_memory':
          return copilotFence(await this.readMemory(deps, claims));
        case 'search_knowledge':
          return copilotFence(await this.searchKnowledge(deps, claims, args));
        case 'find_fact':
          return copilotFence(await this.findFact(deps, claims, args));
        case 'check_rules':
          return copilotFence(await checkRules(deps, claims, args));
        case 'find_shelf_parts':
          return copilotFence(await findShelfParts(deps, claims, args));
        case 'run_test':
          return copilotFence(await runTest(deps, claims, args));
        case 'run_checkup':
          return copilotFence(await runCheckup(deps, claims, args));
        case 'check_session':
          return copilotFence(checkSession(args));
        case 'set_field':
        case 'undo_change':
        case 'restore_change':
        case 'edit_passage':
        case 'add_passage':
        case 'remove_passage':
          return copilotFence(
            await this.once(claims, callId, () =>
              this.writeField(deps, claims, args, callId),
            ),
          );
        default:
          if (isScreenTool(name)) {
            return copilotFence(
              await this.once(claims, callId, () =>
                this.writeField(deps, claims, args, callId),
              ),
            );
          }
      }
    } catch (error) {
      const refusal = refusalOf(error);
      if (refusal) return copilotFence({ refused: refusal.reason, ...refusal });
      const message = error instanceof Error ? error.message : String(error);
      this.logger.warn(
        `[COPILOT_CORE] ${name} failed: ${message.slice(0, 200)}`,
      );
      return {
        ok: false,
        error: "That didn't work on our side, and nothing changed.",
      };
    }
    return { refused: 'Unknown tool.', code: 'refused' };
  }

  /** Build a card without writing (a change tool's args). Refused when the write would be. */
  async propose(
    name: string,
    authorization: string | undefined,
    body: unknown,
  ): Promise<Record<string, unknown>> {
    const claims = await this.verifyAs(authorization);
    const args = (body ?? {}) as Record<string, any>;
    if (!isChangeTool(name)) {
      return { refused: 'Only a change has a card.', code: 'refused' };
    }
    if (!claims.tools.includes(name)) {
      return { refused: 'This run may not use that tool.', code: 'role' };
    }
    const deps = this.depsOf(claims);
    if (!deps) return { refused: 'This run has ended.', code: 'gone' };
    try {
      // The same permission check the write makes, first (§7b): never a card it would refuse.
      const allowed = await deps.permission.allowedActions(
        claims.chatbotId,
        claims.userId,
      );
      if (!toolsAllowed([name], allowed).length) {
        const action = COPILOT_TOOL_ACTIONS[name];
        const denied = action ? allowed.denied[action] : undefined;
        return copilotFence({
          refused: 'This person may not do that here.',
          code: 'role',
          reason: denied?.reason ?? 'role',
          who: denied?.who ?? null,
        });
      }
      return copilotFence(
        name === 'undo_change'
          ? await this.proposeUndo(deps, claims, args)
          : name === 'restore_change'
            ? await this.proposeRestore(deps, claims, args)
            : isPassageTool(name)
              ? await this.proposePassageCard(deps, claims, name, args)
              : isScreenTool(name)
                ? await this.proposeScreenCard(deps, claims, name, args)
                : await this.proposeField(deps, claims, args),
      );
    } catch (error) {
      const refusal = refusalOf(error);
      if (refusal) return copilotFence({ refused: refusal.reason, ...refusal });
      const message = error instanceof Error ? error.message : String(error);
      this.logger.warn(
        `[COPILOT_CORE] propose ${name} failed: ${message.slice(0, 200)}`,
      );
      return {
        ok: false,
        error: "That didn't work on our side, and nothing changed.",
      };
    }
  }

  // ── tools ─────────────────────────────────────────────────────────

  private async readBot(
    deps: CopilotCoreDeps,
    claims: CopilotRunClaims,
    args: Record<string, any>,
  ) {
    if (args.field) {
      const read = await deps.registry.read(
        claims.chatbotId,
        String(args.field),
      );
      return {
        ok: true,
        field: read.field.name,
        label: read.field.label,
        value: read.value,
        version: read.version,
      };
    }
    const snapshot = await deps.registry.snapshot(
      claims.chatbotId,
      claims.userId,
    );
    return {
      ok: true,
      live: snapshot.live,
      // The overview stays small enough that no field is cut off: values are previews, and
      // `read_bot {field}` reads one in full.
      fields: snapshot.fields.map((f) => ({
        field: f.name,
        label: f.label,
        value: preview(f.value),
      })),
    };
  }

  /** What this person may do on this bot, from the permission catalogue (§7b). */
  private async allowedActions(
    deps: CopilotCoreDeps,
    claims: CopilotRunClaims,
  ) {
    await deps.access.assertMember(claims.chatbotId, claims.userId);
    const allowed = await deps.permission.allowedActions(
      claims.chatbotId,
      claims.userId,
    );
    return { ok: true, ...allowed };
  }

  /**
   * What is left before going live, as the go-live gate counts it (§7c). Going live and the terms
   * are the owner's own steps on the screen: `who` says so.
   */
  private async getReadiness(deps: CopilotCoreDeps, claims: CopilotRunClaims) {
    await deps.access.assertMember(claims.chatbotId, claims.userId);
    const readiness = await deps.readiness.get(claims.chatbotId);
    return {
      ok: true,
      left_to_do: readiness.leftToDo,
      can_go_live: readiness.canGoLive,
      items: readiness.items.map((i) => ({
        key: i.key,
        state: i.state,
        closed_by: CLOSED_BY[i.who],
        reason: i.reason,
        where: i.where,
        // SV3-12: the button that closes it in one click, named for the Copilot to point at.
        ...(i.fix?.field === 'safetyPack'
          ? { one_click: '"Use the matching safety rules" there' }
          : {}),
      })),
    };
  }

  /**
   * This bot's spend this month from the usage records (§7d). Amounts go to its creator only; an
   * empty record is said as such, never filled in.
   */
  /**
   * SV3-32 (E-30b): the questions people asked that it couldn't answer, most asked first, as the
   * Questions it can't answer yet screen lists them (personal details already hidden there).
   */
  private async unansweredQuestions(
    deps: CopilotCoreDeps,
    claims: CopilotRunClaims,
  ) {
    await deps.access.assertMember(claims.chatbotId, claims.userId);
    if (!deps.gaps) return { ok: true, available: false };
    const real = (await deps.gaps.list(claims.chatbotId, claims.userId))
      .filter((g) => g.kind === 'real')
      .sort((a, b) => b.count - a.count);
    return {
      ok: true,
      total: real.length,
      questions: real
        .slice(0, 10)
        .map((g) => ({ question: g.question, times_asked: g.count })),
      // COPY: needs approval (SV3-32)
      where: 'Knowledge → Questions it can’t answer yet',
    };
  }

  private async getUsage(deps: CopilotCoreDeps, claims: CopilotRunClaims) {
    const member = await deps.access.assertMember(
      claims.chatbotId,
      claims.userId,
    );
    const figure = await deps.usage.usage({
      chatbotId: claims.chatbotId,
      viewerUserId: claims.userId,
      creatorUserId: member.chatbot.createdBy ?? null,
    });
    return {
      ok: true,
      recorded: figure.recorded,
      amounts: figure.amounts,
      ...(figure.who ? { who: figure.who } : {}),
      period: figure.period,
      currency: figure.currency,
      bot_usd: figure.botMicros == null ? null : figure.botMicros / 1_000_000,
      account_usd:
        figure.accountMicros == null ? null : figure.accountMicros / 1_000_000,
      complete: figure.complete,
      where: 'Usage',
    };
  }

  /**
   * The bot's recent setting changes, newest first, this thread's own first (§4f step 1). Values are
   * previews; an Undo card shows them whole.
   */
  private async readHistory(
    deps: CopilotCoreDeps,
    claims: CopilotRunClaims,
    args: Record<string, any>,
  ) {
    await deps.access.assertMember(claims.chatbotId, claims.userId);
    const rows = await deps.changes.history(
      claims.chatbotId,
      { limit: HISTORY_LIMIT * 3 },
      claims.userId,
    );
    const field = args.field ? String(args.field) : null;
    const changes = rows
      .map((r) => ({ ...r, field: partOfRow(r) }))
      .filter((r) => r.field && !r.undone && (!field || r.field === field))
      .slice(0, HISTORY_LIMIT)
      .map((r) => ({
        event_id: r.id,
        field: r.field,
        label: r.label ?? (r.field === 'knowledge' ? 'Knowledge' : r.field),
        when: r.at,
        who: r.who ?? r.by,
        before: preview(r.before),
        after: preview(r.after),
        waiting: r.state === ChangeState.WAITING,
      }));
    // AF2 step 4: the screen changes the Copilot made (lists, …), which those screens don't
    // keep in History: Undo takes them back with their inverse.
    const session = await deps.sessions.ensure(claims.chatbotId, claims.userId);
    const screen = screenChangesOf(session.metadata)
      .filter((r) => !r.undone && (!field || r.part.kind === field))
      .map((r) => ({
        event_id: r.id,
        field: r.part.kind,
        label: r.label,
        when: r.at,
        who: 'Copilot',
        before: preview(r.before),
        after: preview(r.after),
        waiting: false,
      }));
    const all = [...screen, ...changes]
      .sort((a, b) => String(b.when).localeCompare(String(a.when)))
      .slice(0, HISTORY_LIMIT);
    return { ok: true, label: 'History', changes: all };
  }

  /** An Undo card: the event's before comes back, approved like any change (§4f step 2). */
  private async proposeUndo(
    deps: CopilotCoreDeps,
    claims: CopilotRunClaims,
    args: Record<string, any>,
  ) {
    const eventId = String(args.event_id ?? '');
    const stepId = String(args.step_id ?? '').slice(0, 80);
    const screen = await this.proposeScreenUndo(deps, claims, eventId, stepId);
    if (screen) return screen;
    const rows = await deps.changes.history(
      claims.chatbotId,
      { limit: 200 },
      claims.userId,
    );
    const row = rows.find((r) => r.id === eventId);
    if (!row || !partOfRow(row)) {
      return { refused: 'That change was not found.', code: 'gone' };
    }
    if (row.undone) {
      return {
        refused: 'That change was already undone.',
        code: 'already_undone',
      };
    }
    if (!row.field) return this.proposeKnowledgeUndo(deps, claims, row, stepId);
    await deps.registry.assertMayWrite(
      claims.chatbotId,
      row.field,
      claims.userId,
    );
    const read = await deps.registry.read(claims.chatbotId, row.field);
    if (same(read.value, row.before)) {
      return { refused: 'It already has that value.', code: 'unchanged' };
    }
    const session = await deps.sessions.ensure(claims.chatbotId, claims.userId);
    const card: CopilotCoreCard = {
      ...withWords({
        id: randomUUID(),
        field: read.field.name,
        label: read.field.label,
        before: read.value,
        after: row.before,
        // Edited since: the card says what else goes back (§4f step 2).
        reason: same(read.value, row.after)
          ? null
          : 'It was changed again after this. Putting it back also undoes that.',
        live: false,
        kind: 'change' as const,
        messageId: claims.messageId ?? '',
        requestedBy: claims.userId,
        at: new Date().toISOString(),
      }),
      graph: {
        threadId: claims.threadId,
        runId: claims.runId,
        stepId,
        beforeHash: read.version,
        undoEventId: row.id,
      },
    };
    await deps.sessions.keepConfirmation(session.id, card);
    return {
      ok: true,
      confirmation_id: card.id,
      before_hash: read.version,
      label: card.label,
      before: card.before,
      after: card.after,
      card,
    };
  }

  /**
   * AF2: an Undo card for a passage change (History's own Undo of a knowledge row): the words it
   * had come back. Nothing to read back as a field: the History row says it was undone.
   */
  private async proposeKnowledgeUndo(
    deps: CopilotCoreDeps,
    claims: CopilotRunClaims,
    row: AssistantChangeView,
    stepId: string,
  ) {
    const session = await deps.sessions.ensure(claims.chatbotId, claims.userId);
    const card: CopilotCoreCard = {
      id: randomUUID(),
      field: 'knowledge',
      knowledge: { op: 'edit', passageIds: [] },
      label: row.label ?? 'Knowledge',
      before: row.after ?? null,
      after: row.before ?? null,
      reason: null,
      live: false,
      kind: 'change' as const,
      messageId: claims.messageId ?? '',
      requestedBy: claims.userId,
      at: new Date().toISOString(),
      graph: {
        threadId: claims.threadId,
        runId: claims.runId,
        stepId,
        beforeHash: row.id,
        undoEventId: row.id,
      },
    };
    await deps.sessions.keepConfirmation(session.id, card);
    return {
      ok: true,
      confirmation_id: card.id,
      before_hash: row.id,
      label: card.label,
      before: card.before,
      after: card.after,
      card,
    };
  }

  /**
   * AF2: a Restore card (History's "Restore this version", J47): the value an older change set
   * comes back as a new change. A row the History can only undo, or a value it has now, is refused.
   */
  private async proposeRestore(
    deps: CopilotCoreDeps,
    claims: CopilotRunClaims,
    args: Record<string, any>,
  ) {
    const eventId = String(args.event_id ?? '');
    const stepId = String(args.step_id ?? '').slice(0, 80);
    const to = args.to === 'before' ? 'before' : 'after';
    if (!deps.changes.restore) {
      return { refused: 'That cannot be restored here.', code: 'refused' };
    }
    const rows = await deps.changes.history(
      claims.chatbotId,
      { limit: 200 },
      claims.userId,
    );
    const row = rows.find((r) => r.id === eventId);
    if (!row?.field) {
      return { refused: 'That change was not found.', code: 'gone' };
    }
    await deps.registry.assertMayWrite(
      claims.chatbotId,
      row.field,
      claims.userId,
    );
    const read = await deps.registry.read(claims.chatbotId, row.field);
    const value = row[to];
    if (same(read.value, value)) {
      return { refused: 'It already has that value.', code: 'unchanged' };
    }
    // Putting back a less safe value is the owner's own call (§7b), as for any change (J22).
    const def = configField(read.field.name);
    if (def && loosensSafety(def, read.value, value)) {
      const allowed = await deps.permission.allowedActions(
        claims.chatbotId,
        claims.userId,
      );
      if (!allowed.allowed.includes('safety.loosen')) {
        return {
          refused: 'Only an owner may make it less safe.',
          code: 'role',
          reason: 'owner_only_loosen',
          who: allowed.denied['safety.loosen']?.who ?? 'owner',
        };
      }
    }
    const session = await deps.sessions.ensure(claims.chatbotId, claims.userId);
    const card: CopilotCoreCard = {
      ...withWords({
        id: randomUUID(),
        field: read.field.name,
        label: read.field.label,
        before: read.value,
        after: value,
        reason: null,
        live: false,
        kind: 'change' as const,
        messageId: claims.messageId ?? '',
        requestedBy: claims.userId,
        at: new Date().toISOString(),
      }),
      graph: {
        threadId: claims.threadId,
        runId: claims.runId,
        stepId,
        beforeHash: read.version,
        restoreEventId: row.id,
        restoredAt: row.at,
        restoreTo: to,
      },
    };
    await deps.sessions.keepConfirmation(session.id, card);
    return {
      ok: true,
      confirmation_id: card.id,
      before_hash: read.version,
      label: card.label,
      before: card.before,
      after: card.after,
      card,
    };
  }

  /** AF2: a passage card (`copilot-part-tools.ts`), kept with exactly what Approve writes. */
  private async proposePassageCard(
    deps: CopilotCoreDeps,
    claims: CopilotRunClaims,
    tool: string,
    args: Record<string, any>,
  ) {
    const stepId = String(args.step_id ?? '').slice(0, 80);
    if (!isPassageTool(tool)) {
      return { refused: 'Unknown tool.', code: 'refused' };
    }
    const built = await proposePassage(deps, claims, tool, args);
    if ('refused' in built) return built;
    const session = await deps.sessions.ensure(claims.chatbotId, claims.userId);
    const card: CopilotCoreCard = {
      id: randomUUID(),
      field: 'knowledge',
      knowledge: built.knowledge,
      label: built.label,
      before: built.before,
      after: built.after,
      reason: null,
      live: false,
      kind: 'change' as const,
      messageId: claims.messageId ?? '',
      requestedBy: claims.userId,
      at: new Date().toISOString(),
      graph: {
        threadId: claims.threadId,
        runId: claims.runId,
        stepId,
        beforeHash: built.version,
        passage: { tool, plan: built.plan },
      },
    };
    await deps.sessions.keepConfirmation(session.id, card);
    return {
      ok: true,
      confirmation_id: card.id,
      before_hash: built.version,
      label: card.label,
      before: card.before,
      after: card.after,
      card,
    };
  }

  /**
   * AF2 step 4: a screen card (a list, …) from the screen tool's own propose, which reads the
   * part through the screen's service and checks what its write would refuse. Nothing is written.
   */
  private async proposeScreenCard(
    deps: CopilotCoreDeps,
    claims: CopilotRunClaims,
    tool: string,
    args: Record<string, any>,
    undoes?: string,
  ) {
    const stepId = String(args.step_id ?? '').slice(0, 80);
    const built = await SCREEN_TOOLS[tool].propose(deps, claims, args);
    if (isRefusal(built)) return built;
    const session = await deps.sessions.ensure(claims.chatbotId, claims.userId);
    const card: CopilotCoreCard = {
      id: randomUUID(),
      field: built.part.kind,
      label: built.label,
      before: built.before,
      after: built.after,
      reason: built.reason ?? null,
      live: false,
      kind: built.kind ?? ('change' as const),
      messageId: claims.messageId ?? '',
      requestedBy: claims.userId,
      at: new Date().toISOString(),
      graph: {
        threadId: claims.threadId,
        runId: claims.runId,
        stepId,
        beforeHash: built.version,
        screen: {
          tool,
          plan: built.plan,
          part: built.part,
          inverse: built.inverse,
          ...(built.noUndo ? { noUndo: built.noUndo } : {}),
          ...(undoes ? { undoes } : {}),
        },
      },
    };
    await deps.sessions.keepConfirmation(session.id, card);
    return {
      ok: true,
      confirmation_id: card.id,
      before_hash: built.version,
      label: card.label,
      before: card.before,
      after: card.after,
      card,
    };
  }

  /** The Undo of a screen change the Copilot made: its inverse, as a new card. */
  private async proposeScreenUndo(
    deps: CopilotCoreDeps,
    claims: CopilotRunClaims,
    eventId: string,
    stepId: string,
  ) {
    const session = await deps.sessions.ensure(claims.chatbotId, claims.userId);
    const row = screenChangesOf(session.metadata).find((r) => r.id === eventId);
    if (!row) return null;
    if (row.undone) {
      return {
        refused: 'That change was already undone.',
        code: 'already_undone',
      };
    }
    if (!row.inverse || !isScreenTool(row.inverse.tool)) {
      return {
        refused: row.noUndo || 'That change cannot be taken back here.',
        code: 'refused',
      };
    }
    // The inverse is the same screen's tool: its propose checks it as any change (role, stale).
    const allowed = await deps.permission.allowedActions(
      claims.chatbotId,
      claims.userId,
    );
    if (!toolsAllowed([row.inverse.tool], allowed).length) {
      return { refused: 'This person may not do that here.', code: 'role' };
    }
    return this.proposeScreenCard(
      deps,
      claims,
      row.inverse.tool,
      { ...row.inverse.args, step_id: stepId },
      row.id,
    );
  }

  private async proposeField(
    deps: CopilotCoreDeps,
    claims: CopilotRunClaims,
    args: Record<string, any>,
  ) {
    const field = String(args.field ?? '');
    const stepId = String(args.step_id ?? '').slice(0, 80);
    if (!field) return { refused: 'Which setting?', code: 'refused' };
    // The write's own permission check, first: never a card Confirm would refuse (J45).
    await deps.registry.assertMayWrite(claims.chatbotId, field, claims.userId);
    const read = await deps.registry.read(claims.chatbotId, field);
    // A setting made of parts sent as JSON text ('{"name":"Saathi Helpline",…}'): its object. The
    // planner did this, and the name was saved as the JSON itself.
    if (
      isPlainRecord(read.value) &&
      typeof args.value === 'string' &&
      /^\s*\{[\s\S]*\}\s*$/.test(args.value)
    ) {
      try {
        const parsed: unknown = JSON.parse(args.value);
        const current = read.value as Record<string, unknown>;
        if (isPlainRecord(parsed)) {
          const known = Object.fromEntries(
            Object.entries(parsed).filter(
              ([k, v]) => k in current && v !== null && v !== undefined,
            ),
          );
          args.value = { ...current, ...known };
        }
      } catch {
        // Not JSON after all: plain words, handled below.
      }
    }
    // A setting made of parts ({ name, nameInChat }) given as plain words: the words are its main
    // part, the one named like the setting; the other parts keep their values.
    if (isPlainRecord(read.value) && typeof args.value === 'string') {
      if (!(read.field.name in read.value)) {
        return {
          refused: `This setting has parts: send { ${Object.keys(read.value).join(', ')} }.`,
          code: 'wrong_shape',
        };
      }
      args.value = { ...read.value, [read.field.name]: args.value };
    }
    // A setting with fixed choices ("warm | friendly | …") takes one of them, never its hint.
    const choices = choicesOf(configField(read.field.name)?.hint);
    if (choices && typeof args.value === 'string') {
      const pick = choices.find(
        (c) => c.toLowerCase() === String(args.value).trim().toLowerCase(),
      );
      if (!pick) {
        return {
          refused: `Pick one of: ${choices.join(', ')}.`,
          code: 'wrong_shape',
        };
      }
      args.value = pick;
    }
    // A value of the wrong shape (text for a list, a list for text) is never put on a card.
    if (
      read.value != null &&
      Array.isArray(read.value) !== Array.isArray(args.value)
    ) {
      return {
        refused: Array.isArray(read.value)
          ? 'This setting is a list: send the whole list.'
          : 'This setting is not a list.',
        code: 'wrong_shape',
      };
    }
    if (same(read.value, args.value)) {
      // S-199: saying the value it already has still answers its interview question (as v1
      // does); otherwise a step with a default (Language) is asked again and again.
      await deps.interview
        ?.noteFieldChanged?.(claims.chatbotId, claims.userId, field)
        .catch((error) =>
          this.logger.warn(
            `[COPILOT_CORE] interview topic not covered: ${String(error).slice(0, 200)}`,
          ),
        );
      return { refused: 'It already has that value.', code: 'unchanged' };
    }
    // Making it less safe is the owner's own call (§7b): never a card for anyone else (J22).
    const def = configField(read.field.name);
    if (def && loosensSafety(def, read.value, args.value)) {
      const allowed = await deps.permission.allowedActions(
        claims.chatbotId,
        claims.userId,
      );
      if (!allowed.allowed.includes('safety.loosen')) {
        return {
          refused: 'Only an owner may make it less safe.',
          code: 'role',
          reason: 'owner_only_loosen',
          who: allowed.denied['safety.loosen']?.who ?? 'owner',
        };
      }
    }
    // A closer ("ok", "bas", "ठीक आहे") closes a question; it is never saved as a value (§4g).
    if (isCloser(args.value)) {
      return { refused: 'That closes the question.', code: 'closer' };
    }
    const session = await deps.sessions.ensure(claims.chatbotId, claims.userId);
    const card: CopilotCoreCard = {
      ...withWords({
        id: randomUUID(),
        field: read.field.name,
        label: read.field.label,
        before: read.value,
        after: args.value,
        reason: null,
        live: false,
        kind: 'change' as const,
        messageId: claims.messageId ?? '',
        requestedBy: claims.userId,
        at: new Date().toISOString(),
      }),
      graph: {
        threadId: claims.threadId,
        runId: claims.runId,
        stepId,
        beforeHash: read.version,
      },
    };
    await deps.sessions.keepConfirmation(session.id, card);
    return {
      ok: true,
      confirmation_id: card.id,
      before_hash: read.version,
      label: card.label,
      before: card.before,
      after: card.after,
      card,
    };
  }

  /** Write the accepted card, as the person, at the card's before-value. */
  private async writeField(
    deps: CopilotCoreDeps,
    claims: CopilotRunClaims,
    args: Record<string, any>,
    callId?: string,
  ) {
    const session = await deps.sessions.ensure(claims.chatbotId, claims.userId);
    const card = (session.metadata?.confirmations ?? {})[
      String(args.confirmation_id ?? '')
    ] as CopilotCoreCard | undefined;
    if (
      !card?.graph ||
      card.requestedBy !== claims.userId ||
      // A setting's card writes only that setting; a screen tool's own `field` is a detail.
      (args.field && !card.graph.screen && args.field !== card.field)
    ) {
      return {
        refused: 'That card was already answered or has expired.',
        code: 'gone',
      };
    }
    try {
      if (card.graph.screen) {
        const answer = await this.writeScreenCard(
          deps,
          claims,
          card,
          args,
          callId,
        );
        await deps.sessions.dropConfirmation(session.id, card.id);
        return answer;
      }
      if (
        card.graph.passage ||
        (card.graph.undoEventId && card.field === 'knowledge')
      ) {
        const answer = await this.writeKnowledgeCard(
          deps,
          claims,
          card,
          args,
          callId,
        );
        await deps.sessions.dropConfirmation(session.id, card.id);
        return answer;
      }
      const result = card.graph.undoEventId
        ? await this.undoCard(deps, claims, card, args)
        : card.graph.restoreEventId
          ? await this.restoreCard(deps, claims, card, args)
          : await this.writeCard(deps, claims, card, args);
      await deps.sessions.dropConfirmation(session.id, card.id);
      return this.receipt(deps, claims, card, result, callId);
    } catch (error) {
      // A stale or refused card is settled: the graph proposes again, or says why.
      if (refusalOf(error))
        await deps.sessions.dropConfirmation(session.id, card.id);
      throw error;
    }
  }

  private writeCard(
    deps: CopilotCoreDeps,
    claims: CopilotRunClaims,
    card: CopilotCoreCard,
    args: Record<string, any>,
  ): Promise<ConfigWriteResult> {
    const target = deps.registry.leverWrite
      ? deps.registry.leverWrite(card.field, card.after)
      : { field: card.field, value: card.after };
    return deps.registry.write(claims.chatbotId, target.field, target.value, {
      actor: ChangeActor.PERSON,
      origin: ChangeOrigin.COPILOT,
      userId: claims.userId,
      confirmedBy: 'confirm_card',
      copilotMessageId: card.messageId || null,
      // Hook 3: the card's before-value. Changed since, it is refused, never overwritten.
      version: String(args.before_hash ?? card.graph.beforeHash),
    });
  }

  /** The History's own Undo, once the value is still what the card showed (hook 3). */
  private async undoCard(
    deps: CopilotCoreDeps,
    claims: CopilotRunClaims,
    card: CopilotCoreCard,
    args: Record<string, any>,
  ): Promise<ConfigWriteResult> {
    const now = await deps.registry.read(claims.chatbotId, card.field);
    if (now.version !== String(args.before_hash ?? card.graph.beforeHash)) {
      throw new ConflictException({
        errorCode: 'stale_field',
        message: 'It changed after the card was made.',
      });
    }
    return deps.changes.undo(
      claims.chatbotId,
      card.graph.undoEventId!,
      claims.userId,
    );
  }

  /** History's "Restore this version", once the value is still what the card showed (hook 3). */
  private async restoreCard(
    deps: CopilotCoreDeps,
    claims: CopilotRunClaims,
    card: CopilotCoreCard,
    args: Record<string, any>,
  ): Promise<ConfigWriteResult> {
    const now = await deps.registry.read(claims.chatbotId, card.field);
    if (now.version !== String(args.before_hash ?? card.graph.beforeHash)) {
      throw new ConflictException({
        errorCode: 'stale_field',
        message: 'It changed after the card was made.',
      });
    }
    return deps.changes.restore!(
      claims.chatbotId,
      card.graph.restoreEventId!,
      claims.userId,
      card.graph.restoreTo ?? 'after',
    );
  }

  /**
   * AF2: a passage card, or the Undo of a passage change, written through the book (or History's
   * Undo) as the person, and its receipt from a read-back: the passages' words as the book now
   * has them, or the History row now marked undone.
   */
  private async writeKnowledgeCard(
    deps: CopilotCoreDeps,
    claims: CopilotRunClaims,
    card: CopilotCoreCard,
    args: Record<string, any>,
    callId?: string,
  ) {
    let ok: boolean;
    let state: 'live' | 'waiting' = 'live';
    let operationId: string | null = null;
    if (card.graph.passage) {
      const written = await writePassage(
        deps,
        claims,
        card.graph.passage.plan,
        String(args.before_hash ?? card.graph.beforeHash),
        { operationId: randomUUID(), copilotMessageId: card.messageId || null },
      );
      ok = written.ok;
      state = written.waiting ? 'waiting' : 'live';
      operationId = written.operationId;
    } else {
      const eventId = card.graph.undoEventId!;
      await deps.changes.undo(claims.chatbotId, eventId, claims.userId);
      const rows = await deps.changes.history(
        claims.chatbotId,
        { limit: 200 },
        claims.userId,
      );
      ok = rows.find((r) => r.id === eventId)?.undone === true;
    }
    if (ok) {
      await this.noteDone(deps, claims, {
        label: card.label,
        id: operationId ?? card.graph.undoEventId!,
        undoes: card.graph.undoEventId ?? null,
        staged: state === 'waiting',
      });
    }
    return {
      ok: true,
      receipt_id: operationId ?? card.graph.undoEventId,
      part: { kind: 'knowledge', key: 'knowledge', label: card.label },
      diff: ok
        ? [
            {
              field: 'knowledge',
              label: card.label,
              before: card.before,
              after: card.after,
            },
          ]
        : [],
      checks: [{ check_id: 'read_back_is_the_card', ok }],
      state,
      // History's Undo takes a passage change back: its row arrives a moment after the write.
      undo: {
        event_id: null,
        operation_id: operationId,
        available: !!operationId,
      },
      undoes: card.graph.undoEventId ?? null,
      step_id: card.graph.stepId,
      call_id: callId ?? null,
    };
  }

  /**
   * AF2 step 4: a screen card written through the screen's own service, as the person, and its
   * receipt from a read-back of the part. Undo is the inverse, kept on the session.
   */
  private async writeScreenCard(
    deps: CopilotCoreDeps,
    claims: CopilotRunClaims,
    card: CopilotCoreCard,
    args: Record<string, any>,
    callId?: string,
  ) {
    const screen = card.graph.screen!;
    const { ok, shown, row } = await writeScreen(
      deps,
      claims,
      screen,
      card,
      String(args.before_hash ?? card.graph.beforeHash),
    );
    if (ok) {
      await this.noteDone(deps, claims, {
        label: card.label,
        id: row.id,
        undoes: screen.undoes ?? null,
        staged: false,
      });
    }
    // The change in the card's own words, for the receipt line (TL-18, TL-19 for an Undo).
    let undoesLabel: string | null = null;
    if (screen.undoes) {
      const session = await deps.sessions.ensure(
        claims.chatbotId,
        claims.userId,
      );
      undoesLabel =
        screenChangesOf(session.metadata).find((r) => r.id === screen.undoes)
          ?.label ?? null;
    }
    return {
      ok: true,
      receipt_id: row.id,
      screen: true,
      label: card.label,
      undoes_label: undoesLabel,
      part: screen.part,
      diff: ok
        ? [
            {
              field: screen.part.kind,
              label: card.label,
              before: card.before,
              after: shown,
            },
          ]
        : [],
      checks: [{ check_id: 'read_back_is_the_card', ok }],
      state: 'live',
      undo: {
        event_id: ok ? row.id : null,
        available: ok && !!row.inverse,
        ...(row.inverse ? {} : { why: row.noUndo ?? null }),
      },
      undoes: screen.undoes ?? null,
      step_id: card.graph.stepId,
      call_id: callId ?? null,
    };
  }

  /**
   * The receipt (§4e), from a read-back of the part, not the write's own word: an empty diff is
   * not Done, and the value read back must be the card's.
   */
  private async receipt(
    deps: CopilotCoreDeps,
    claims: CopilotRunClaims,
    card: CopilotCoreCard,
    result: ConfigWriteResult,
    callId?: string,
  ) {
    const back = await deps.registry.read(claims.chatbotId, result.field);
    const label = result.label || card.label;
    const changed = !same(result.before, back.value);
    if (changed) {
      await this.noteDone(deps, claims, {
        label,
        id: result.event.id,
        undoes: card.graph.undoEventId ?? null,
        staged: !!result.staged,
      });
      // The interview counts a confirmed change as its topic answered, as v1 does: a topic
      // with a default (Language) is otherwise asked again after it was confirmed.
      await deps.interview
        ?.noteFieldChanged?.(claims.chatbotId, claims.userId, result.field)
        .catch((error) =>
          this.logger.warn(
            `[COPILOT_CORE] interview topic not covered: ${String(error).slice(0, 200)}`,
          ),
        );
    }
    return {
      ok: true,
      receipt_id: result.event.id,
      part: { kind: 'field', key: result.field, label },
      diff: !changed
        ? []
        : [
            {
              field: result.field,
              label,
              before: result.before,
              after: back.value,
            },
          ],
      checks: [
        {
          check_id: 'read_back_is_the_card',
          ok:
            same(back.value, card.after) ||
            (result.field !== card.field && same(back.value, result.after)) ||
            readBackHasParts(back.value, card.after),
        },
      ],
      state: result.staged ? 'waiting' : 'live',
      undo: { event_id: result.event.id, available: true },
      undoes: card.graph.undoEventId ?? null,
      ...(card.graph.restoreEventId
        ? {
            restores: card.graph.restoreEventId,
            restored_at: card.graph.restoredAt ?? null,
          }
        : {}),
      step_id: card.graph.stepId,
      call_id: callId ?? null,
    };
  }

  /** A write made at most once per call id (live: the shared call store; eval: in memory). */
  private async once(
    claims: CopilotRunClaims,
    callId: string | undefined,
    run: () => Promise<Record<string, unknown>>,
  ): Promise<Record<string, unknown>> {
    const id = callId ? String(callId).slice(0, 160) : null;
    if (!id) return run();
    if (claims.sandbox) {
      const key = `${claims.sandbox}:${id}`;
      const kept = this.sandboxReplies.get(key);
      if (kept) return kept;
      const answer = await run();
      if (answer.ok !== false) this.sandboxReplies.set(key, answer);
      return answer;
    }
    if (!this.calls) return run();
    const agent = COPILOT_CORE.CALL_STORE_AGENT;
    const claim = await this.calls.claim(
      agent,
      claims.threadId,
      id,
      'set_field',
    );
    if (claim.kind === 'replay') return claim.answer;
    if (claim.kind === 'busy') {
      return { refused: 'That change is already being made.', code: 'refused' };
    }
    try {
      const answer = await run();
      if (answer.ok === false)
        await this.calls.release(agent, claims.threadId, id);
      else await this.calls.finish(agent, claims.threadId, id, answer);
      return answer;
    } catch (error) {
      const refusal = refusalOf(error);
      if (refusal) {
        const answer = { refused: refusal.reason, ...refusal };
        await this.calls.finish(agent, claims.threadId, id, answer);
        return answer;
      }
      await this.calls.release(agent, claims.threadId, id);
      throw error;
    }
  }
}
