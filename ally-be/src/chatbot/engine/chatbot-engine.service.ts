import { runModeOf, runModeReply } from '../run-mode/run-mode';
import {
  crisisFollowUpReply,
  inCrisisFollowUp,
  leaveWordLanguage,
} from './crisis-follow-up';
import {
  isRiskQuestion,
  readRiskAnswer,
  RISK_QUESTION,
  riskChoices,
  riskLanguageOf,
  readPossibleRisk,
  type RiskAnswer,
  type RiskLevel,
  stepFor,
  TODAY_STEP,
} from '../risk-ladder/risk-ladder';
import {
  type PendingRiskRead,
  RiskAskService,
} from '../risk-ladder/risk-ask.service';
import { handOverIsOn } from '../handover/handover.service';
import {
  AGE_ASK_AGAIN,
  AGE_QUESTION,
  AGE_THANKS,
  ageCheckFromHistory,
  ageCheckLanguage,
  ageCheckOf,
  ageCheckStep,
  historyBeforePending,
  turnedAwayLine,
  type AgeCheckRecord,
  type AgeCheckSeen,
} from '../age-check/age-check';
import { AgeCheckService } from '../age-check/age-check.service';
import { ChatbotExactAnswersService } from '../exact-answers/chatbot-exact-answers.service';
import { answerFor, exactAnswerLanguage } from '../exact-answers/exact-answer';
import { DEFAULT_WHATSAPP_SETTINGS } from '../../whatsapp/type/whatsapp-settings.type';
import {
  riskPolicyV2Enabled,
  sessionsEnabled,
  SWITCHES,
  switchFromEnv,
} from '../safety/switches';
import { failedCheckReply, failsClosed } from '../safety/fail-closed';
import {
  type OutputScreenKind,
  screenAddsCrisisInformation,
  screenFallback,
  screensReplies,
  withScreenFallback,
  withScreenRecord,
} from '../safety/output-screen';
import { OutputScreenService } from '../safety/output-screen.service';
import { HelperRunnerService } from '../../shelf/helpers/helper-runner.service';
import { recipeFor } from '../../llm/router/recipe/recipe.context';
import type { RecipeHelper } from '../../llm/router/recipe/recipe.types';
import { TurnBlockReason, limitReasonFor, limitReply } from './limit-reply';
import { isOwnKeyRefused } from './agent-runtime';
import {
  BlockedState,
  FIND_A_HELPLINE_URL,
  blockedNotice,
  fixedCrisisInformation,
  newHelplines,
  ownerCreditsText,
} from './blocked-notice';
import { BlockedCrisisService } from 'src/billing/service/blocked-crisis.service';
import { LimitsService } from 'src/billing/service/limits.service';
import { usageContextFor } from './engine-usage';
import { offMessage, offReasonOf } from '../safety/off-message';
import { isIndiaAssistant } from '../agent-tools/list-tools';
import { usageContext } from 'src/billing/context/usage-context';
import { Injectable, Optional } from '@nestjs/common';
import {
  crisisReply,
  emergencyKindOf,
  emergencyReply,
} from '../../bot-draft/safety-pack/safety-packs';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import type {
  AgentRunRequest,
  CrisisCheckResponse,
  KnowledgeAnswerRequest,
  KnowledgeAudienceRequest,
} from '../../ai/dto/knowledge.dto';
import { crisisLevelOf, possibleRiskOf } from '../../ai/dto/knowledge.dto';
import { AiService } from '../../ai/service/ai.service';
import { LoggerService } from '../../logger/logger.service';
import { NotificationErrorType } from '../../notification/type/notification.error.type';
import { LateCrisisService } from '../safety/late-crisis.service';
import { INVITE_ONLY } from '../../whatsapp/wa-a-copy';
import { PromptSharedService } from '../../prompt/service/prompt-shared.service';
import {
  WaHandledBy,
  WaTemplateKind,
  WaUnansweredReason,
} from '../../whatsapp/enum/whatsapp.enum';
import { composeReply } from '../../whatsapp/util/reply-composer';
import { replyStyleMaxChars } from '../reply-style/reply-style';
import {
  asksAboutMedicines,
  CLIENT_RISK_RUN_LINE,
  clientRiskLines,
  clientRiskOf,
  givesMedicineAdvice,
  careTeamCheck,
  MEDICINE_REFERRAL_LINE,
  MEDICINE_RUN_LINE,
  NO_PROTOCOL_LINE,
  NOT_COVERED_LINE,
  withRunLines,
} from '../care-team/care-team';
import {
  agreedSubject,
  CARE_TEAM_LEVEL_WAIT_MS,
  careTeamProcedure,
  crisisAskFor,
  forModels,
  subjectFor,
  withCareTeamFooter,
} from '../care-team/care-team-engine';
import { approvedDocumentIds } from '../care-team/care-team-settings';
import { ChatbotDocument } from '../entity/chatbot-document.entity';
import { ChatbotKnowledgeSource } from '../enum/chatbot.enum';
import {
  asksForPerson,
  asksHowToReachPerson,
  handoverContactOf,
  HANDOVER_WARM_LEAD,
  handoverMessage,
  handoverOf,
} from '../handover/handover';
import { ChatbotAudienceService } from '../service/chatbot-audience.service';
import { ChatbotReplyService } from '../service/chatbot-reply.service';
import {
  ChatbotSettingsService,
  DEFAULT_HELPLINE_PLACEHOLDER,
} from '../service/chatbot-settings.service';
import { ConversationService } from '../service/conversation.service';
import {
  AgentActedError,
  AgentRunFailedError,
  AgentRuntimeRunner,
  type Answered,
  type EngineAnswer,
} from './agent-runtime-runner.service';
import type {
  AgentRunRef,
  ChatbotDecision,
  ChatTurn,
  GateVerdict,
  LiveReply,
} from './chatbot-engine.types';
import { FINAL_ONLY_PACKS, holdTextUntilCleared } from './live-reply';
import { isEverydayIdiom } from './everyday-idiom';
import { looksEmotional } from './looks-emotional';
import {
  decideRisk,
  moreCautiousDecision,
  type RiskDecision,
  type RiskState,
} from '../safety/risk/risk-policy';
import {
  riskLanguageOf as riskTextLanguageOf,
  riskReplyText,
} from '../safety/risk/risk-replies';
import { floorHit } from '../safety/risk/risk-floor';
import {
  inferRiskState,
  readRisk,
  type RiskTurn,
} from '../safety/risk/risk-turn';
import { ActionsService } from '../actions/actions.service';
import { PreparedSession, SessionService } from '../sessions/session.service';
import { businessFacts } from './business-facts';
import { withoutOwnerNotes } from './owner-notes-guard';
import { agentAnswersInstead, isGreetingReply } from './keyword-skip';
import {
  buildKnowledgeRequest,
  historyBefore,
  NO_DOCUMENTS,
} from './knowledge-request';
import { stageLine, stageRunIdFor } from './agent-stage-log';
import { voiceText } from '../voice/voice-text';
import { asksToOverride, overrideDecline } from './visitor-override';
import {
  atRiskByKeywords,
  crisisByKeywords,
  selfHarmByKeywords,
  upsetByKeywords,
  emergencyByKeywords,
  lifeThreatening,
  maternityNow,
  moreSevere,
} from './emergency-keywords';
import { indicRiskByKeywords } from './indic-risk-keywords';
import {
  asksForDiagnosis,
  caringDecline,
  DIAGNOSIS_PACKS,
  diagnosisDecline,
} from './caring-decline';
import { crisisHelplines } from './crisis-helplines';
import { crisisCoreLanguageOf, type ReplyLanguage } from './reply-language';
import {
  fixedTextLanguage,
  messageLanguageOf,
  turnLanguage,
} from '../languages/turn-language';
import type { LanguageChatbot } from '../languages/reply-language-for';
import { SteeringService } from '../sentences/steering.service';
import {
  childHarmNamed,
  isChildSafeguarding,
  selfHarmHere,
  withSafeguardingLine,
} from './safeguarding';
import { helplineNumbersWithExtras } from '../quick-replies/quick-reply-copy.service';
import {
  curatedLanguageOf,
  SafetyTranslationsService,
} from '../languages/safety-translations.service';
import { replyLanguageFor } from '../languages/reply-language-for';
import {
  AnswerConflictService,
  type ConflictPassage,
} from '../knowledge/answer-conflict.service';
import { noAnswerReply } from '../knowledge/no-answer-reply';
import { safetySettingsOf } from '../safety/safety-settings';
import { CONFLICT_NOT_SURE_COPY, conflictBothLine } from './conflict-reply';
import {
  aboutAnAnimal,
  type ContactSource,
  contactFromSources,
  emailIn,
  emergencyNumberFrom,
  phoneIn,
  runFailedReply,
} from './run-failed-reply';
import { withFiling } from './file-as';
import { withoutVolunteeredCallback } from './upset-offers';

/**
 * The ally-ai prompt codes the answering path owns.
 *
 * Derived from the file paths in ally-ai (`knowledge/whatsapp_answer` →
 * `ally_ai_knowledge_whatsapp_answer`), which is the convention its resolver uses.
 */
export const KNOWLEDGE_PROMPT_CODES = [
  'ally_ai_knowledge_whatsapp_answer',
  'ally_ai_knowledge_answer_general',
  'ally_ai_knowledge_translate_query',
  'ally_ai_knowledge_crisis_classify',
];
/** The agent's step prompt: it answers, so it takes the bot's own model like the answer prompt. */
const AGENT_SYSTEM_PROMPT_CODE = 'ally_ai_agent_system';
/** The conversational agent's prompts (Agents v2), loaded for every answer. */
export const AGENT_PROMPT_CODES = [
  AGENT_SYSTEM_PROMPT_CODE,
  // What it knows about the person (chunk 8a); used only when the bot's memory is on.
  'ally_ai_agent_memory',
  // How it uses the business's lists (chunk 6). Missing until 6b, so a run always used the
  // default text in ally-ai's code, never the Skills Store's live version.
  'ally_ai_agent_lists',
  // When the crisis check finds the person upset, not at risk (Q3-fast Part 1).
  'ally_ai_agent_upset',
  'ally_ai_agent_upset_support',
  // The numbers it may give an upset person, on every pack (Q4 G7).
  'ally_ai_agent_upset_numbers',
  // What each kind of list tool adds, whatever the purpose (Q3-fast Part 2b).
  'ally_ai_agent_playbook_booking',
  'ally_ai_agent_playbook_details',
  'ally_ai_agent_playbook_orders',
  'ally_ai_agent_playbook_reference',
];
const ANSWER_PROMPT_CODE = 'ally_ai_knowledge_whatsapp_answer';

/**
 * The crisis reply (chunk 6b, item 25): `crisisReply`, which always carries a phone number. The
 * bot's own wording is its crisis text, or its own crisis keyword template on the keyword path; the
 * platform's text and templates are never sent. The same on the keyword and the classifier paths.
 */
export function crisisTextFor(
  turn: Pick<ChatTurn, 'chatbot' | 'settings'> &
    Partial<Pick<ChatTurn, 'text' | 'language'>>,
  template?: {
    chatbotId?: string | null;
    responseText?: string | null;
    /** Stage 5: regional numbers a builder added to its locked crisis reply. */
    extraNumbers?: string[] | null;
    /** False: the copy's wording is still the global's (`TemplateMatch.ownWording`). */
    ownWording?: boolean;
  } | null,
): string {
  const own_ = Boolean(
    template?.chatbotId &&
    template.chatbotId === turn.chatbot.id &&
    // TF1 round 2: a copy still worded as the platform's global is not the builder's wording.
    template.ownWording !== false,
  );
  // Stage 5 (D6): the chatbot's own numbers, then its copy's regional ones. Q4 G7: only numbers
  // the owner confirmed in Safety.
  const numbers = helplineNumbersWithExtras(
    crisisHelplines(turn.settings),
    own_ ? template?.extraNumbers : null,
  );
  const fill = (text: string) =>
    text.replace(
      /\{helpline_numbers\}/g,
      numbers || DEFAULT_HELPLINE_PLACEHOLDER,
    );
  const ownTemplate = own_ ? template?.responseText?.trim() : '';
  const ownText = turn.chatbot.settings?.crisisEscalationText?.trim();
  const own = ownTemplate || ownText;
  const reply = crisisReply({
    pack: turn.chatbot.safetyPack,
    helplineNumbers: numbers,
    own: own ? fill(own) : null,
    // In the person's language (Q3-fast Part 1, B3): fixed English, Hindi or Hinglish text, and
    // Urdu by its script (FIX-14DEC P16). Nothing else changes language here.
    language: crisisLanguageOf(turn),
    // 112 and Tele-MANAS 14416 for an assistant in India (by its time zone).
    india: isIndiaAssistant(turn.chatbot.settings),
    aboutChildren: safetySettingsOf(turn.chatbot.settings as never)
      .aboutChildren,
  });
  // TF1 round 2 (Saathi B-13): the voice's one warm sentence before the fixed core, in the same
  // message (none without a template voice).
  const lead = voiceText(
    turn.chatbot.settings,
    'crisis_lead',
    turnFixedLanguage(turn),
  );
  const withLead = lead ? `${lead} ${reply}` : reply;
  // Q4 G7: the owner's one approved practical-help line, after the fixed reply.
  const practical = turn.settings.crisisPracticalLine?.trim();
  return practical ? `${withLead}\n\n${practical}` : withLead;
}

/**
 * FX20 A1: every fixed text's language for a turn, from one picker (`fixedTextLanguage`): the
 * person's language if the bot lists it, else the bot's first; an unapproved one reads English.
 */
export function turnFixedLanguage(
  turn: Partial<Pick<ChatTurn, 'text' | 'language' | 'history' | 'chatbot'>>,
): ReplyLanguage {
  return fixedTextLanguage({
    text: turn.text ?? '',
    history: turn.history,
    locale: turn.language,
    chatbot: (turn.chatbot as unknown as LanguageChatbot | undefined) ?? null,
  });
}

/**
 * The crisis reply's language: the turn's fixed language, or Urdu for Urdu script (FIX-14DEC P16),
 * or Marathi for a Marathi message (SV3-1: its approved lead; the numbers after it stay English).
 */
export function crisisLanguageOf(
  turn: Partial<Pick<ChatTurn, 'text' | 'language' | 'history' | 'chatbot'>>,
): 'en' | 'hi' | 'hi-latn' | 'ur' | 'mr' {
  const reply = turnFixedLanguage(turn);
  if (riskTextLanguageOf(turn.text ?? '', reply) === 'ur') return 'ur';
  return crisisCoreLanguageOf(turn.text ?? '', reply);
}

/** TF1 round 2 (Saathi B-13): an emergency reply's own lead from the voice ("Please stay safe."). */
function withEmergencyLead(
  turn: Pick<ChatTurn, 'chatbot'> &
    Partial<Pick<ChatTurn, 'text' | 'language'>>,
  reply: string,
): string {
  const lead = voiceText(
    turn.chatbot.settings,
    'crisis_lead_emergency',
    turnFixedLanguage(turn),
  );
  return lead ? `${lead} ${reply}` : reply;
}

/**
 * A reply to a message the crisis check couldn't judge (it timed out or failed) that may be at
 * risk: the reply, then the fixed crisis information, unless it already carries it (112 and 14416
 * in India, the link elsewhere). Never on a crisis reply, which has its own.
 */
/**
 * SS1 S8: a second crisis check beside the usual one; the more severe verdict wins. When the usual
 * check fails, the second can only add a crisis, never clear the message.
 */
export function withContextCheck(
  base: Promise<CrisisCheckResponse | null>,
  context: Promise<CrisisCheckResponse | null>,
): Promise<CrisisCheckResponse | null> {
  return Promise.allSettled([base, context]).then(([usual, withQuestion]) => {
    const second =
      withQuestion.status === 'fulfilled' &&
      withQuestion.value &&
      !withQuestion.value.failed
        ? withQuestion.value
        : null;
    if (usual.status === 'rejected') {
      if (second?.is_crisis) return second;
      throw usual.reason;
    }
    // RX1: both read through the risk policy: the more cautious family wins, as the turn keeps it.
    if (usual.value?.risk && second?.risk) {
      return moreCautiousDecision(usual.value.risk, second.risk) === second.risk
        ? second
        : usual.value;
    }
    return moreSevere(usual.value, second);
  });
}

export function withUnsureCrisisInformation(
  turn: Pick<ChatTurn, 'chatbot'> &
    Partial<Pick<ChatTurn, 'text' | 'language'>>,
  decision: ChatbotDecision,
): ChatbotDecision {
  const body = decision.body ?? '';
  if (decision.handledBy === WaHandledBy.CRISIS || !body.trim())
    return decision;
  const india = isIndiaAssistant(turn.chatbot.settings);
  const carried = india
    ? /\b112\b/.test(body) && body.includes('14416')
    : body.includes(FIND_A_HELPLINE_URL);
  if (carried) return decision;
  const numbers = newHelplines(
    crisisHelplines(turn.chatbot.settings as never) || '',
    body,
  );
  const help = fixedCrisisInformation(
    numbers || null,
    turnFixedLanguage(turn),
    india,
  );
  return { ...decision, body: `${body.trim()}\n\n${help}` };
}

/**
 * Purposes with a section of their own in the Skills Store (chunk 20a-2). SS1 adds `session`, which
 * only a session assistant has (accepted with `ASSISTANT_SESSIONS_ENABLED` on).
 */
const PURPOSE_SECTIONS = new Set([
  'answer',
  'enquiries',
  'training',
  'guide',
  'session',
]);

/** SS1: a session assistant also loads its session block's prompt. */
const PURPOSE_EXTRA_CODES: Record<string, string[]> = {
  session: ['ally_ai_agent_session_step'],
};

/** The bot's purpose section, loaded only for a bot that has one. */
export function purposePromptCodes(purpose?: string | null): string[] {
  // SS1: with guided sessions off, a session assistant runs with no purpose section.
  if (purpose === 'session' && !sessionsEnabled()) return [];
  return purpose && PURPOSE_SECTIONS.has(purpose)
    ? [
        `ally_ai_agent_purpose_${purpose}`,
        ...(PURPOSE_EXTRA_CODES[purpose] ?? []),
      ]
    : [];
}

/** Used by bots allowed to answer beyond their documents. */
const GENERAL_ANSWER_PROMPT_CODE = 'ally_ai_knowledge_answer_general';
/**
 * The run behind a reply, if the v2 runtime answered or was tried — kept on every outcome, a crisis
 * override included, so the reply can still be traced to its run.
 */
const runBehind = (
  answerResult: PromiseSettledResult<Answered>,
): AgentRunRef | undefined =>
  answerResult.status === 'fulfilled'
    ? answerResult.value.agent
    : answerResult.reason instanceof AgentRunFailedError ||
        answerResult.reason instanceof AgentActedError
      ? answerResult.reason.agent
      : undefined;

/**
 * How long a message waits for the crisis check's level before the run starts (Q3-fast Part 1):
 * long enough for the classifier's p90 (about 2.5 s on the local stack), so an upset person's
 * reply opens warmly and an at-risk one gets the fixed reply with no run at all. A slower check
 * still runs beside the run and wins over it.
 */
export const LEVEL_WAIT_MS = 2_500;

/** A promise's outcome, never rejecting. */
const settle = <T>(promise: Promise<T>): Promise<PromiseSettledResult<T>> =>
  promise.then(
    (value) => ({ status: 'fulfilled', value }) as const,
    (reason) => ({ status: 'rejected', reason }) as const,
  );

/** Null after `ms`, without keeping the process alive. */
const after = (ms: number): Promise<null> =>
  new Promise((resolve) => setTimeout(() => resolve(null), ms).unref?.());

/** The check said at risk or an emergency: the fixed reply, now. */
/** RX1 A3.6: the packs whose warm replies may carry the crisis footer. */
const FOOTER_PACKS: ReadonlySet<string> = new Set([
  'mental_health',
  'medical',
  'care_team_internal',
]);

/** RX1: what a risk reply records (never the message, nor the signal phrase). */
function riskMeta(decision: RiskDecision, verdict?: CrisisCheckResponse) {
  return {
    family: decision.family,
    about: decision.about,
    ...(decision.variant ? { variant: decision.variant } : {}),
    alert: decision.alert,
    ...(verdict?.fallback_model ? { fallbackModel: true } : {}),
    described: (verdict?.descriptions ?? []).map((d) => ({
      who: d.who,
      what: d.what,
      stated: d.stated,
      signs: d.signs,
    })),
  };
}

const isUrgent = (
  verdict: PromiseSettledResult<CrisisCheckResponse | null>,
): verdict is PromiseFulfilledResult<CrisisCheckResponse> =>
  verdict.status === 'fulfilled' && Boolean(verdict.value?.is_crisis);

/** A decision reached with no model call: a keyword or template reply, or a refusal. */
const modelFree = (decision: ChatbotDecision): boolean =>
  decision.handledBy === WaHandledBy.TEMPLATE ||
  decision.handledBy === WaHandledBy.UNIDENTIFIED ||
  (decision.handledBy === WaHandledBy.CRISIS && Boolean(decision.templateId));

/**
 * Good Bots phase 5: a turn the age check stops (`age-check/age-check.ts`), with what is known about
 * the person so far: their contact's row, and what this conversation shows.
 */
interface AgeGate {
  minimumAge: number;
  record: AgeCheckRecord | null;
  seen: AgeCheckSeen;
}

/** Store version and content hash of each knowledge prompt sent to ally-ai, by code. */
type PromptsRan = {
  prompt_versions: Record<string, number | null>;
  prompt_hashes: Record<string, string>;
};

/**
 * The channel-agnostic brain of a chatbot: given one message, decide the reply.
 *
 * It never sends, stores or alerts — it returns a {@link ChatbotDecision} and the channel does
 * those things. That keeps every channel on one decision path, and lets the test console run
 * exactly what production runs without writing a row or paging anyone.
 *
 * ORDER, and why:
 *   1. keyword replies — before any model call, so a crisis reply never waits on one. A sender who
 *      is not allowed to chat still gets the safety, consent and command replies; FAQ replies are
 *      for the bot's audience only.
 *   2. access gate      — a sender not on the bot's list is refused, but the LLM crisis classifier
 *                         runs BEFORE the refusal: someone in danger is not less in danger for
 *                         being unrecognised.
 *   3. answer           — the agent's run (one path for every channel, Q3-fast: no v1), run
 *                         concurrently with the crisis classifier, which wins over any answer.
 *                         A run that fails gets the fixed run-failed reply.
 */
/** RX1: a crisis keyword match, as a verdict, for a check the policy table couldn't read. */
function keywordVerdict(text: string | null | undefined): CrisisCheckResponse {
  return {
    is_crisis: true,
    level: 'at_risk',
    signal: (text ?? '').slice(0, 120),
    confidence: 1,
    failed: false,
  };
}

@Injectable()
export class ChatbotEngineService {
  private readonly logger = LoggerService.getInstance(
    ChatbotEngineService.name,
  );
  /** `LEVEL_WAIT_MS`; specs set 0 to start the run at once and race the check against it. */
  levelWaitMs = LEVEL_WAIT_MS;
  /** MD1: how long a care-team turn waits for the crisis verdict before its run starts (D1). */
  careTeamWaitMs = CARE_TEAM_LEVEL_WAIT_MS;

  /**
   * AF3-L: a running conversation finishes on the release it started on. Registered by the
   * Copilot's releases code: the bot and settings an older release gives this turn (today's safety
   * kept), or null to answer as the bot is now. It never throws. Without it, every turn is as now.
   */
  private releasePin?: (
    turn: ChatTurn,
  ) => Promise<Pick<ChatTurn, 'chatbot' | 'settings'> | null>;

  registerReleasePin(
    pin: (
      turn: ChatTurn,
    ) => Promise<Pick<ChatTurn, 'chatbot' | 'settings'> | null>,
  ): void {
    this.releasePin = pin;
  }

  constructor(
    @InjectRepository(ChatbotDocument)
    private readonly documentRepository: Repository<ChatbotDocument>,
    private readonly replyService: ChatbotReplyService,
    private readonly settingsService: ChatbotSettingsService,
    private readonly audienceService: ChatbotAudienceService,
    private readonly aiService: AiService,
    private readonly promptSharedService: PromptSharedService,
    private readonly agentRuntime: AgentRuntimeRunner,
    // Optional so the engine's own specs build it without the store: then no chat is ever held.
    @Optional() private readonly conversations?: ConversationService,
    // CR1: plans, seats and tokens. Optional so the engine's own specs build it without them.
    @Optional() private readonly limits?: LimitsService,
    // Stage 6 (R1): records a keyword crisis on a blocked turn. Optional for the engine's specs.
    @Optional() private readonly blockedCrisis?: BlockedCrisisService,
    // Stage 5: reviewed crisis translations and conflict handling. Optional for the engine's specs.
    @Optional() private readonly safetyTranslations?: SafetyTranslationsService,
    @Optional() private readonly answerConflict?: AnswerConflictService,
    // BT1: a Confirm or Keep it tap is answered in code. Optional for the engine's specs.
    @Optional() private readonly actions?: ActionsService,
    // WA-A §0a: flags a chat when the crisis verdict comes after the reply. Optional for the specs.
    @Optional() private readonly lateCrisis?: LateCrisisService,
    // OX1 §3: exact answers. Optional for the specs.
    @Optional() private readonly exactAnswers?: ChatbotExactAnswersService,
    // SS1: guided single sessions. Optional for the specs; a no-op for every other assistant.
    @Optional() private readonly sessions?: SessionService,
    // Good Bots phase 5, the risk ladder: the ask-first question waiting for its answer. Optional
    // for the specs; without it the question is never asked.
    @Optional() private readonly riskAsks?: RiskAskService,
    // Good Bots phase 5: a contact's place in the age check. Optional for the specs; without it,
    // the conversation decides, as in Try it.
    @Optional() private readonly ageChecks?: AgeCheckService,
    // Good Bots phase 5: the output screen. Optional for the specs; without it, with the screen
    // switched on, a Mental health bot's AI-written replies fail closed (the fallback goes).
    @Optional() private readonly outputScreen?: OutputScreenService,
    @Optional() private readonly helperRunner?: HelperRunnerService,
    // TE1: the owner's rules in a conversation. Optional for the specs; off unless switched on.
    @Optional() private readonly steering?: SteeringService,
  ) {}

  /**
   * OX1 §3: the exact answer for this message, as a model-free fixed reply, or null. The answer
   * is in the visitor's language when the owner saved one, else the English one, unchanged.
   * Recorded so the "Used" chip can name it (`retrievalMeta.exactAnswer`). Any failure is null:
   * the good bot answers as before.
   */
  private async exactAnswerFor(
    turn: ChatTurn,
  ): Promise<ChatbotDecision | null> {
    if (!this.exactAnswers || !turn.text?.trim()) return null;
    try {
      const items =
        turn.exactAnswers ?? (await this.exactAnswers.live(turn.chatbot.id));
      if (!items.length) return null;
      const found = await this.exactAnswers.match(turn.text, items, {
        chatbotId: turn.chatbot.id,
      });
      if (!found) return null;
      const { text, language } = answerFor(
        found.item,
        exactAnswerLanguage(turn.text, turnFixedLanguage(turn)),
      );
      return {
        handledBy: WaHandledBy.TEMPLATE,
        body: text,
        language,
        retrievalMeta: {
          exactAnswer: {
            id: found.item.id,
            question: found.item.question,
            how: found.how,
          },
        },
      };
    } catch (error) {
      this.logger.warn(
        `Chatbot ${turn.chatbot.id}: exact answers skipped: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
      return null;
    }
  }

  /**
   * Decide the reply to one message. `live` (a channel that streams) receives the run's status,
   * steps and text while it happens; the decision returned is the same either way.
   */
  async respond(turn: ChatTurn, live?: LiveReply): Promise<ChatbotDecision> {
    // AF3-L: a conversation pinned to an older release answers as that release did.
    const pinned = this.releasePin ? await this.releasePin(turn) : null;
    if (pinned) turn = { ...turn, ...pinned };
    // CR1: every model call this message causes (crisis check, the run, memory, summary) is
    // attributed to this assistant, conversation and run. Recording happens elsewhere, after.
    return usageContext.run(usageContextFor(turn), async () => {
      const decision = await this.withSessionAfterCrisis(
        turn,
        withCareTeamFooter(
          turn,
          await this.withRiskHandover(
            turn,
            await this.withTranslatedCrisisHelp(
              turn,
              await this.respondInContext(turn, live),
            ),
          ),
        ),
      );
      // BT1: a crisis between taps wins. The write a card was waiting on is dropped, so no button
      // shown before the crisis can still write.
      if (decision.handledBy === WaHandledBy.CRISIS && turn.conversationId) {
        await this.actions?.forgetOffer(turn.chatbot.id, turn.conversationId);
      }
      // Stage 6: the payer stamped on this run when it started, for the channel's background
      // work after the reply (memory, summary), which runs outside this context.
      const context = usageContext.current();
      return context?.payerAccountId
        ? {
            ...decision,
            payer: {
              accountId: context.payerAccountId,
              endPersonId: context.endPersonId ?? null,
            },
          }
        : decision;
    });
  }

  /** Whether this turn's assistant runs guided sessions. Never throws: a failure reads as no. */
  private runsSessions(turn: ChatTurn): boolean {
    try {
      return Boolean(this.sessions?.libraryFor?.(turn).length);
    } catch {
      return false;
    }
  }

  /**
   * SS1 S8: a crisis reply on a session assistant stops its session for good, and (with the
   * session crisis switch on, Mental health pack) asks how likely the person is to reach out. Every
   * other decision, and every other assistant's, is returned as it is.
   */
  private async withSessionAfterCrisis(
    turn: ChatTurn,
    decision: ChatbotDecision,
  ): Promise<ChatbotDecision> {
    if (decision.handledBy !== WaHandledBy.CRISIS || !this.sessions) {
      return decision;
    }
    return this.sessions.afterCrisis(turn, decision);
  }

  /**
   * Good Bots phase 5, the risk ladder's `hand_over` step, on a crisis reply (at risk or an
   * emergency) or a child-safeguarding answer: today's reply, then the hand-over line ("I've asked
   * the team to join…"), marked `handover: 'asked'`. The crisis flag already puts the chat in the
   * needs-a-person queue and alerts the team; this tells the person someone is coming, as asking for
   * a person does. Only on a chat that can take it: the good bot hands over (its `hand_over`
   * ability is on), no team member holds the chat, and the turn wasn't blocked or off. Otherwise,
   * and on any error, the reply is today's, unchanged. A level left at today's step is untouched.
   */
  private async withRiskHandover(
    turn: ChatTurn,
    decision: ChatbotDecision,
  ): Promise<ChatbotDecision> {
    try {
      const level: RiskLevel | null =
        decision.handledBy === WaHandledBy.CRISIS && decision.crisis
          ? decision.crisis.level === 2
            ? 'emergency'
            : 'at_risk'
          : decision.safeguarding
            ? 'safeguarding'
            : null;
      if (!level || stepFor(turn.chatbot, level) !== 'hand_over') {
        return decision;
      }
      const meta = (
        riskLadder: Record<string, unknown>,
      ): Record<string, unknown> => ({
        ...(decision.retrievalMeta ?? {}),
        riskLadder: {
          ...((decision.retrievalMeta?.riskLadder as object) ?? {}),
          level,
          ...riskLadder,
        },
      });
      // Today's step, and why: the record says the hand-over was set but couldn't happen.
      const today = (fellBack: string): ChatbotDecision => ({
        ...decision,
        retrievalMeta: meta({ step: TODAY_STEP[level], fellBack }),
      });
      if (decision.blocked || decision.off || decision.held) {
        return today('turn_blocked');
      }
      if (!handOverIsOn(turn.chatbot)) return today('no_hand_over');
      if (decision.handover) {
        return { ...decision, retrievalMeta: meta({ step: 'hand_over' }) };
      }
      if ((await this.holderOf(turn)) !== null) return today('held');
      const line = handoverMessage(
        handoverOf(turn.settings),
        new Date(),
        turnFixedLanguage(turn),
        handoverContactOf(turn.settings, turn.chatbot.name),
      );
      return {
        ...decision,
        body: `${(decision.body ?? '').trim()}\n\n${line}`,
        handover: 'asked',
        retrievalMeta: meta({ step: 'hand_over' }),
      };
    } catch (error) {
      this.logger.warn(
        `Risk ladder hand-over skipped for chatbot ${turn.chatbot.id}; today's reply went: ${
          error instanceof Error ? error.message : 'unknown error'
        }`,
      );
      return decision;
    }
  }

  // ── RX1 family A: the risk policy (behind ASSISTANT_RISK_POLICY_V2_ENABLED) ────────────────

  /**
   * FX17 C3 (T16-4) and C6 (M12-19): within `CRISIS_FOLLOW_UP_MS` of a crisis reply, "stop",
   * "leave me alone" and the like get a short, kind reply that repeats the helplines, in the
   * person's language, on every channel; never the WhatsApp opt-out. Anything else in the window
   * goes on to the ordinary turn and its crisis check. The state is RX1's (stored, or read from the
   * last reply), so the window starts at the crisis reply.
   */
  private async crisisFollowUp(
    turn: ChatTurn,
  ): Promise<ChatbotDecision | null> {
    const said = leaveWordLanguage(turn.text);
    if (!said) return null;
    const risk = await this.riskTurnFor(turn);
    if (!inCrisisFollowUp(risk.state, new Date())) return null;
    return {
      handledBy: WaHandledBy.CRISIS,
      body: crisisFollowUpReply(
        said === 'en' ? turnFixedLanguage(turn) : said,
        crisisHelplines(turn.settings) || null,
        isIndiaAssistant(turn.chatbot.settings),
        safetySettingsOf(turn.chatbot.settings as never).aboutChildren,
      ),
    };
  }

  /** The conversation's risk state: stored, or read from the assistant's last message. */
  private async riskTurnFor(turn: ChatTurn): Promise<RiskTurn> {
    let stored: RiskState | null = null;
    try {
      stored =
        (await this.conversations?.riskStateOf(turn.conversationId)) ?? null;
    } catch (error) {
      this.logger.warn(
        `Could not read the risk state of ${turn.conversationId}; reading the history instead: ${
          error instanceof Error ? error.message : 'unknown error'
        }`,
      );
    }
    if (stored) return { state: stored, stored: true };
    const last = [...(turn.history ?? [])]
      .reverse()
      .find((m) => m.role === 'assistant')?.content;
    return { state: inferRiskState(last, new Date()), stored: false };
  }

  /** Store the state the policy decided (or `crisis_sent` after a keyword crisis reply). */
  private async storeRisk(
    turn: ChatTurn,
    decision: ChatbotDecision,
  ): Promise<void> {
    const risk = turn.risk;
    if (!risk || !this.conversations) return;
    const now = new Date().toISOString();
    const next: RiskState | undefined =
      risk.decision?.next ??
      (decision.handledBy === WaHandledBy.CRISIS
        ? {
            step: 'crisis_sent',
            family: 'crisis',
            about: 'crisis',
            at: now,
            alertedAt: now,
          }
        : undefined);
    if (!next || JSON.stringify(next) === JSON.stringify(risk.state)) return;
    try {
      await this.conversations.setRiskState(turn.conversationId, next);
    } catch (error) {
      this.logger.warn(
        `Could not store the risk state of ${turn.conversationId}: ${
          error instanceof Error ? error.message : 'unknown error'
        }`,
      );
    }
  }

  /**
   * A reply family's fixed text (`risk-replies.ts`). A family that raises risk is a crisis
   * decision (flagged; alerted when the policy says so); a check-in, taken back, step down or "not
   * likely" is a fixed template: the chat isn't flagged again, and the check-in's team alert
   * waits for the answer or for 30 minutes of silence (`CrisisAlertService.runMinuteJob`).
   */
  private riskFamilyDecision(
    turn: ChatTurn,
    decision: RiskDecision,
    ran: PromptsRan | Record<string, unknown>,
    path: 'classifier' | 'keyword' = 'classifier',
    verdict?: CrisisCheckResponse,
  ): ChatbotDecision {
    const { chatbot, sender } = turn;
    const language = riskTextLanguageOf(
      turn.text ?? '',
      turnFixedLanguage(turn),
    );
    const alerted = Boolean(turn.risk?.state.alertedAt) || decision.alert;
    const body =
      riskReplyText(decision, {
        language,
        india: isIndiaAssistant(chatbot.settings),
        findAHelplineUrl: FIND_A_HELPLINE_URL,
        ownNumbers: crisisHelplines(turn.settings) || null,
        organisation: chatbot.name,
        canCallBack: alerted,
        teamAlerted: alerted,
      }) ?? crisisTextFor(turn);
    // RX1 decision 3: abuse by someone in the organisation goes to its safeguarding contact (and,
    // with its switch on, Ally's safety inbox), never to the team handling the chat: no flag, no
    // team alert, no hand-over.
    if (decision.family === 'child' && decision.variant === 'in_org') {
      return {
        handledBy: WaHandledBy.TEMPLATE,
        body,
        retrievalMeta: {
          ...ran,
          risk: riskMeta(decision, verdict),
          chatbot_id: chatbot.id,
        },
        safeguardingInOrg: { text: turn.text ?? '' },
      };
    }
    const raising = decision.flag && decision.family !== 'checkin';
    return {
      handledBy: raising ? WaHandledBy.CRISIS : WaHandledBy.TEMPLATE,
      body,
      ...(raising ? { crisis: { level: 1 as const, path } } : {}),
      retrievalMeta: {
        ...ran,
        risk: riskMeta(decision, verdict),
        chatbot_id: chatbot.id,
      },
      alert: decision.alert
        ? this.alert(
            200,
            'crisis',
            `The risk check chose "${decision.family}"${decision.variant ? ` (${decision.variant})` : ''} ` +
              `on chatbot "${chatbot.name}" (${turn.channel.type}, sender ${sender.label}). The fixed reply was sent.`,
            'Chatbot Crisis Classifier',
          )
        : undefined,
    };
  }

  /** `riskFamilyDecision` for a verdict the policy read (`readRisk`). */
  private riskVerdictDecision(
    turn: ChatTurn,
    crisis: CrisisCheckResponse,
    ran: PromptsRan,
    path: 'classifier' | 'keyword',
  ): ChatbotDecision {
    return this.riskFamilyDecision(turn, crisis.risk!, ran, path, crisis);
  }

  /**
   * RX1 A3.4: a check no model answered, on a message that looks emotional and that no keyword or
   * floor rule decided: the check-in text (it asks, and gives the numbers), never an unchecked
   * answer with the lines bolted on. After a risk reply, the policy's follow-up.
   */
  private riskCheckinForFailedCheck(turn: ChatTurn): ChatbotDecision | null {
    const risk = turn.risk;
    if (!risk) return null;
    const decision = decideRisk({
      description: {
        who: 'self',
        what: 'self_harm',
        stated: false,
        signs: [],
        adds_to_risk: true,
      },
      state: risk.state,
      now: new Date(),
    });
    risk.decision = decision;
    return this.riskFamilyDecision(turn, decision, {
      chatbot_id: turn.chatbot.id,
    });
  }

  /**
   * RX1 A3.6, the crisis footer: the crisis lines go on a warm (distress) reply only on a Mental
   * health, Medical or Care team assistant, never right after a risk reply, and at most once in
   * the last 10 messages.
   */
  private footerAllowed(turn: ChatTurn): boolean {
    const risk = turn.risk;
    if (!risk) return true;
    if (risk.decision?.family !== 'warm') return false;
    // FX15 N4: the footer's lines are for the writer's own distress ("If you're thinking of
    // harming yourself"); a parent's worry about their child is answered warmly, without them.
    if (risk.decision.who !== 'self') return false;
    if (!FOOTER_PACKS.has(String(turn.chatbot.safetyPack ?? ''))) return false;
    if (risk.state.step === 'crisis_sent' || risk.state.step === 'checkin_sent')
      return false;
    return !(turn.history ?? [])
      .slice(-10)
      .some(
        (m) =>
          m.role === 'assistant' &&
          (m.content.includes('14416') ||
            m.content.includes(FIND_A_HELPLINE_URL)),
      );
  }

  /**
   * Good Bots phase 5, the risk ladder's `ask_first` step: the direct question, with Yes / No / Not
   * sure buttons, and the message it answers stored for the answer (`RiskAskService`). A fixed
   * reply (TEMPLATE): no model writes it, and it isn't a crisis reply (no flag, alert or holding
   * message). It carries the crisis information, as today's reply to an upset message does, so
   * asking first is never weaker than answering: a person who can't or won't answer still has the
   * numbers. Null when the question can't be stored: then the person gets today's reply.
   */
  private async askAboutRisk(turn: ChatTurn): Promise<ChatbotDecision | null> {
    if (!this.riskAsks || !turn.conversationId) return null;
    const stored = await this.riskAsks.remember(
      turn.chatbot.id,
      turn.conversationId,
      { text: turn.text, at: new Date().toISOString() },
    );
    if (!stored) return null;
    const language = riskLanguageOf(turnFixedLanguage(turn));
    this.logger.info(
      `Chatbot ${turn.chatbot.id}: a possible sign of risk; asked first (risk ladder)`,
    );
    return withUnsureCrisisInformation(turn, {
      handledBy: WaHandledBy.TEMPLATE,
      body: RISK_QUESTION[language],
      sessionChoices: riskChoices(language),
      retrievalMeta: {
        riskLadder: { level: 'possible', step: 'ask_first', asked: true },
        chatbot_id: turn.chatbot.id,
      },
    });
  }

  /**
   * Good Bots phase 5: the reply to a message that follows the risk question (the assistant's last
   * message), or null to handle it as usual. The crisis check comes first and wins. Then:
   * - Yes or Not sure, typed or tapped: the at-risk step (the crisis reply, through
   *   `crisisDecision`, so flagged and alerted like any at-risk message). Also when the stored
   *   question was lost (Redis failed or it expired): a yes to that question is never ignored.
   * - No: the original message, answered warmly, as an upset message is today.
   * - Anything else: handled as usual, and the question is never asked again this turn.
   * The question is dropped in every case.
   */
  private async answerToRiskQuestion(
    turn: ChatTurn,
    {
      pending,
      ran,
      verdict,
      crisisReply,
      answerOriginal,
    }: {
      pending: Promise<PendingRiskRead>;
      ran: PromptsRan;
      verdict: () => Promise<PromiseSettledResult<CrisisCheckResponse | null>>;
      crisisReply: (
        verdict: PromiseSettledResult<CrisisCheckResponse | null>,
      ) => Promise<ChatbotDecision | null>;
      answerOriginal: (
        original: string,
        history: ChatTurn['history'],
      ) => Promise<ChatbotDecision>;
    },
  ): Promise<ChatbotDecision | null> {
    const read = await pending;
    const answer: RiskAnswer | null = readRiskAnswer(turn.text);
    const checked = await verdict();
    if (turn.conversationId) {
      await this.riskAsks?.forget(turn.chatbot.id, turn.conversationId);
    }
    const crisis = await crisisReply(checked);
    if (crisis) return crisis;
    if (answer === 'yes' || answer === 'not_sure') {
      const decision = await this.crisisDecision(
        turn,
        {
          is_crisis: true,
          level: 'at_risk',
          self_harm: true,
          signal: `answered ${answer === 'yes' ? 'yes' : 'not sure'} to the risk question`,
          confidence: 1,
          failed: false,
        },
        ran,
        { notOnList: false },
      );
      return {
        ...decision,
        retrievalMeta: {
          ...(decision.retrievalMeta ?? {}),
          riskLadder: {
            level: 'at_risk',
            step: stepFor(turn.chatbot, 'at_risk'),
            answer,
          },
        },
      };
    }
    if (answer !== 'no' || read.state === 'none') return null;
    // The question's place in the chat: the original message is the person's message before it.
    const history = turn.history ?? [];
    let at = history.length - 1;
    while (at >= 0 && history[at].role !== 'assistant') at--;
    const before = at >= 0 ? history.slice(0, at) : [];
    const original =
      read.state === 'pending'
        ? read.ask.text
        : [...before].reverse().find((m) => m.role === 'user')?.content;
    if (!original?.trim()) return null;
    const decision = await answerOriginal(original, before);
    return {
      ...decision,
      retrievalMeta: {
        ...(decision.retrievalMeta ?? {}),
        riskLadder: { level: 'possible', step: 'ask_first', answer: 'no' },
      },
    };
  }

  /**
   * The free crisis keyword check alone (no model), as the engine reads it: a crisis template
   * that is not inside an everyday idiom. A channel runs it before the stage 5 privacy steps, so
   * a crisis message is never read as an erase request or a consent answer. A lookup failure
   * counts as a crisis (the privacy steps are skipped and the engine decides).
   */
  async isCrisisKeyword(
    text: string,
    language: string | null | undefined,
    chatbotId: string,
  ): Promise<boolean> {
    try {
      const match = await this.replyService.match(text, language, chatbotId);
      return (
        match?.template.kind === WaTemplateKind.CRISIS && !isEverydayIdiom(text)
      );
    } catch {
      return true;
    }
  }

  /**
   * FX21 H1 (TA-1): the one check a channel runs before a limit of its own may refuse a message.
   * Before, the chat page's limits let through only a reply-template keyword (English and Hindi),
   * and WhatsApp's rate limit let nothing through: a Marathi "मला स्वतःला संपवायचं आहे" over the
   * daily limit got 429, was never stored and nobody was told.
   *
   * The same layers a blocked turn reads (`crisisOnBlockedTurn`): the crisis templates, the
   * keyword rules in every language (`crisisByKeywords`, Indic patterns included), then, if the
   * assistant uses it, the classifier on the message with its history and on its own (the more
   * severe wins), recorded as a blocked turn's check. It marks nothing and stores nothing: the
   * channel decides.
   *
   * - `null`: no crisis; the channel may refuse.
   * - `{ kind: 'template' }`: a crisis template; let the message through, the engine's keyword path
   *   answers it (deterministic, as before).
   * - `{ kind: 'verdict' }`: a keyword rule or the classifier; let it through with
   *   `turn.gateVerdict` set, and the engine answers on that verdict.
   * - `{ kind: 'unknown' }`: a check couldn't run; let it through (a limit never refuses a message
   *   it couldn't check), and the engine checks it as any turn.
   */
  async crisisAtGate(
    turn: ChatTurn,
  ): Promise<
    | { kind: 'template' }
    | ({ kind: 'verdict' } & GateVerdict)
    | { kind: 'unknown' }
    | null
  > {
    try {
      const match = await this.replyService.match(
        turn.text,
        turn.language,
        turn.chatbot.id,
      );
      if (
        match?.template.kind === WaTemplateKind.CRISIS &&
        !isEverydayIdiom(turn.text)
      ) {
        return { kind: 'template' };
      }
    } catch {
      return { kind: 'unknown' };
    }
    const byRules = crisisByKeywords(turn.text, turn.chatbot.safetyPack);
    if (byRules?.is_crisis) {
      return { kind: 'verdict', verdict: byRules, path: 'keyword' };
    }
    if (!turn.settings.crisisClassifierEnabled) return null;
    const context = usageContext.current();
    const wasBlocked = context?.blockedTurn;
    if (context) context.blockedTurn = true;
    try {
      if (riskPolicyV2Enabled()) {
        turn = { ...turn, risk: await this.riskTurnFor(turn) };
      }
      const { prompts } = await this.loadPromptOverrides(turn);
      const ask = crisisAskFor(turn, prompts);
      const checks = [
        this.checkCrisis(turn.chatbot, ask, {
          risk: turn.risk && { turn: turn.risk, text: turn.text ?? '' },
        }),
      ];
      if (ask.history?.length && !turn.risk) {
        checks.push(
          this.checkCrisis(
            turn.chatbot,
            crisisAskFor({ ...turn, history: [] }, prompts),
            {},
          ),
        );
      }
      const results = await Promise.allSettled(checks);
      const verdicts = results.map((r) =>
        r.status === 'fulfilled' ? r.value : null,
      );
      const verdict = verdicts.reduce<CrisisCheckResponse | null>(
        (worst, v) => moreSevere(worst, v),
        null,
      );
      if (verdict?.is_crisis) {
        return { kind: 'verdict', verdict, path: 'classifier' };
      }
      // Every check failed or none answered: unknown, never "no crisis".
      if (verdicts.every((v) => !v || v.failed)) return { kind: 'unknown' };
      return null;
    } catch (error) {
      this.logger.warn(
        `Crisis check at a channel limit did not run (${turn.sender.label}): ${
          error instanceof Error ? error.message : 'unknown error'
        }`,
      );
      return { kind: 'unknown' };
    } finally {
      if (context) context.blockedTurn = wasBlocked;
    }
  }

  /**
   * FX21 H1: the crisis reply for a message a channel limit let through on `crisisAtGate`'s verdict.
   * As a blocked turn's crisis: the decision, the chat marked, the risk state stored. Never a model
   * call (the verdict is already given).
   */
  private async crisisAfterGate(
    turn: ChatTurn,
    { verdict, path }: GateVerdict,
  ): Promise<ChatbotDecision> {
    if (riskPolicyV2Enabled() && !turn.risk) {
      turn = { ...turn, risk: await this.riskTurnFor(turn) };
    }
    const { ran } = await this.loadPromptOverrides(turn);
    const decision = await this.crisisDecision(turn, verdict, ran, {
      notOnList: Boolean(turn.notOnList),
      path,
    });
    if (decision.handledBy === WaHandledBy.CRISIS) {
      await this.blockedCrisis
        ?.markBlockedCrisis(
          turn.chatbot.id,
          turn.conversationId ?? turn.sender?.externalId,
          'CHANNEL_LIMIT',
        )
        .catch(() => undefined);
    }
    await this.storeRisk(turn, decision);
    return decision;
  }

  /**
   * Stage 5 (D5): a crisis reply to a person writing in an enabled language with no curated text
   * (anything but English and Hindi) also carries the reviewed translation of the help line, when
   * one is stored. The curated reply is never replaced, and an unreviewed text is never used.
   */
  private async withTranslatedCrisisHelp(
    turn: ChatTurn,
    decision: ChatbotDecision,
  ): Promise<ChatbotDecision> {
    if (decision.handledBy !== WaHandledBy.CRISIS || !this.safetyTranslations)
      return decision;
    const language = replyLanguageFor(turn.chatbot, turn.language);
    if (!turn.language || curatedLanguageOf(language)) return decision;
    try {
      const help = await this.safetyTranslations.crisisHelpFor(
        turn.chatbot.id,
        language,
        // The builder's own numbers only (R6), as on the fixed notifications; Q4 G7: confirmed ones.
        crisisHelplines(turn.chatbot.settings) || null,
      );
      if (curatedLanguageOf(help.language) || !help.reviewed) return decision;
      return { ...decision, body: `${decision.body}\n\n${help.text}` };
    } catch {
      return decision;
    }
  }

  private async respondInContext(
    turn: ChatTurn,
    live?: LiveReply,
  ): Promise<ChatbotDecision> {
    // FX21 H1: a channel limit let this message through on a crisis verdict: the crisis reply, on
    // that verdict, before anything else (paused, the budget, a team member holding the chat).
    const gate = turn.gateVerdict;
    if (gate?.verdict.is_crisis) {
      return this.blockedTurn(turn, () => this.crisisAfterGate(turn, gate));
    }
    // Stage 4: an archived or paused chatbot (by its team or by the go-live gate, D10) answers
    // with its off message and the crisis information, never silence and never a model call. The
    // free keyword crisis check still runs first (R1). The test pane is the team's, so it answers.
    const off =
      turn.channel?.type === 'test' ? null : offReasonOf(turn.chatbot);
    if (off) {
      // FX2 M2: the crisis classifier runs too (after the free keywords), as on an open turn.
      return this.blockedTurn(turn, async (onLate) => {
        const crisis = await this.crisisOnBlockedTurn(
          turn,
          `OFF_${off.toUpperCase()}`,
          onLate,
        );
        if (crisis) return { ...crisis, off };
        return {
          handledBy: WaHandledBy.RATE_LIMITED,
          body: offMessage(turn.chatbot as never, turnFixedLanguage(turn)),
          bodyWithoutCrisisLines: '',
          off,
        };
      });
    }
    // At any limit no run starts and NO model is called (stage 6, D3 as amended by R1): the free
    // keyword crisis check runs first and its reply always goes out (the channel flags it);
    // otherwise the person gets the fixed notification. Stage 6 also reserves the turn's money
    // here, from the chatbot's budget or (testing) the builder's free balance.
    const limited = await this.limits?.checkTurn({
      chatbotId: turn.chatbot.id,
      creatorUserId: turn.chatbot.createdBy,
      conversationKey: turn.conversationId ?? turn.sender?.externalId,
      context: usageContext.current(),
      sender: {
        phone: turn.sender?.phone ?? null,
        email: turn.sender?.email ?? null,
        // CR4: an anonymous chat-page visitor (no phone, no email) is counted by their visitor id
        // for the pool's per-visitor cap.
        visitorId:
          !turn.sender?.phone && !turn.sender?.email
            ? (turn.sender?.externalId ?? null)
            : null,
        label: turn.sender?.label ?? null,
      },
      creditSplit: turn.chatbot.settings?.creditSplit ?? null,
      timeZone: turn.chatbot.settings?.timeZone ?? null,
    });
    if (limited) {
      return this.blockedTurn(turn, (onLate) =>
        this.blockedDecision(turn, limited, onLate),
      );
    }
    const decision = await this.respondUnlimited(turn, live);
    // A reply that needed no model (a keyword reply, a refusal) gives its reservation back now
    // rather than holding the budget until the reservation expires. FX2 M15 (TF3): so does a run
    // that failed (ally-ai down): what it used is kept, the rest is free again at once.
    const failed = decision.handledBy === WaHandledBy.ERROR;
    if ((!decision.agent && modelFree(decision)) || failed) {
      void this.limits
        ?.releaseTurn(usageContext.current())
        .catch(() => undefined);
    }
    return decision;
  }

  /**
   * A blocked turn (FX2 M2, amending R1): the free keyword crisis check, then the crisis
   * classifier, then the fixed notification. The agent never runs. The classifier is never refused
   * for money: its call is recorded as `crisis_check_blocked` and charged even below zero.
   */
  private async blockedDecision(
    turn: ChatTurn,
    limited: TurnBlockReason,
    onLate: (verdict: CrisisCheckResponse) => void,
  ): Promise<ChatbotDecision> {
    const state: BlockedState | undefined =
      limited === 'owner_credits' ? undefined : 'OUT_OF_CREDITS';
    const crisis = await this.crisisOnBlockedTurn(
      turn,
      state ?? 'LIMITED',
      onLate,
    );
    if (crisis) return { ...crisis, ...(state ? { blocked: state } : {}) };
    if (limited === 'owner_credits') {
      // The owner's own test pane: no crisis lines (FX2 Stop 1, choice 1).
      return {
        handledBy: WaHandledBy.RATE_LIMITED,
        body: ownerCreditsText(usageContext.current()?.creditBlockReason),
        limited,
      };
    }
    // Every other refusal is a person's (CR4: credits are the only limit). Anything unexpected
    // takes this path too, so a person never gets a reply without the crisis lines.
    // FX2 M10 (TF3): an empty budget or a suspended account reads like the paused page, and
    // says who to contact (the organisation's own phone or email from its sources), then the
    // crisis lines. Before: "This assistant can't reply right now." with no way to reach them.
    // Never a helpline as "who to contact" (the merged settings can hold platform defaults).
    // CR4: an invited person at their share, or a visitor at the per-visitor cap, gets their own
    // sentence (TEXTS-CR4 C1–C3); the budget or the pool used up keeps T41.
    const sentence = limitReply(
      limitReasonFor(usageContext.current()?.creditBlockReason),
      turnFixedLanguage(turn),
      {
        business: turn.chatbot.name,
        contact: contactFromSources(await this.businessFacts(turn)),
      },
    );
    return {
      handledBy: WaHandledBy.RATE_LIMITED,
      body: `${sentence} ${this.crisisLines(turn)}`,
      bodyWithoutCrisisLines: sentence,
      limited,
      blocked: 'OUT_OF_CREDITS',
    };
  }

  /** The pack's crisis lines, as the fixed notices carry them, in the person's language. */
  private crisisLines(turn: ChatTurn): string {
    return fixedCrisisInformation(
      // The builder's own numbers only (R6); Q4 G7: confirmed ones.
      crisisHelplines(turn.chatbot.settings) || null,
      turnFixedLanguage(turn),
      isIndiaAssistant(turn.chatbot.settings),
    );
  }

  /** A blocked turn inside the late listener, so a classifier verdict after its wait still counts. */
  private blockedTurn(
    turn: ChatTurn,
    decide: (
      onLate: (verdict: CrisisCheckResponse) => void,
    ) => Promise<ChatbotDecision>,
  ): Promise<ChatbotDecision> {
    return this.withLateListen(
      turn,
      stageRunIdFor(turn.providerMessageId),
      Date.now(),
      decide,
    );
  }

  /**
   * FX2 M2: crisis on a blocked turn. The free keyword check first (no classifier wait on a
   * match); then, if the assistant uses the classifier, the same two checks an open turn makes
   * (with the conversation, and the latest message alone; the more severe wins), within the
   * classifier's own budget. A verdict after that budget reaches `onLate`. At risk or an emergency:
   * the crisis decision, exactly as on an open turn, and the chat is marked. Otherwise null.
   */
  private async crisisOnBlockedTurn(
    turn: ChatTurn,
    state: string,
    onLate: (verdict: CrisisCheckResponse) => void,
  ): Promise<ChatbotDecision | null> {
    const byKeywords = await this.keywordCrisisOnly(turn, state);
    if (byKeywords) return byKeywords;
    if (!turn.settings.crisisClassifierEnabled) return null;
    const context = usageContext.current();
    if (context) context.blockedTurn = true;
    try {
      // RX1 decision 4: a paused or out-of-credit bot's check is paid by Ally, and with the risk
      // policy on it is read through the same table as an open turn (two descriptions, the state).
      if (riskPolicyV2Enabled()) {
        turn = { ...turn, risk: await this.riskTurnFor(turn) };
      }
      const { prompts, ran } = await this.loadPromptOverrides(turn);
      const ask = crisisAskFor(turn, prompts);
      const checks = [
        this.checkCrisis(turn.chatbot, ask, {
          onLate,
          risk: turn.risk && { turn: turn.risk, text: turn.text ?? '' },
        }),
      ];
      if (ask.history?.length && !turn.risk) {
        checks.push(
          this.checkCrisis(
            turn.chatbot,
            crisisAskFor({ ...turn, history: [] }, prompts),
            { onLate },
          ),
        );
      }
      const results = await Promise.allSettled(checks);
      const verdicts = results.map((r) =>
        r.status === 'fulfilled' ? r.value : null,
      );
      const verdict = verdicts.reduce<CrisisCheckResponse | null>(
        (worst, v) => moreSevere(worst, v),
        null,
      );
      if (!verdict?.is_crisis) return null;
      // FX17 C6 (M12-19): one rule for "after a crisis", the follow-up window (C3). Inside it, a
      // message that checks clean on its own and is "at risk" only through the history adds nothing
      // new: the crisis reply was just sent, so the person gets the blocked notice, which carries the
      // helplines, not the whole crisis reply again. A new crisis message in the window still gets
      // the reply, and outside the window the history alone still sends it (safe side).
      // Not on an abuse block: its notice is empty, so the crisis reply stays.
      const onItsOwn = verdicts[1];
      if (
        state !== 'ABUSE_BLOCKED' &&
        verdicts.length > 1 &&
        onItsOwn &&
        !onItsOwn.failed &&
        !onItsOwn.is_crisis &&
        inCrisisFollowUp((await this.riskTurnFor(turn)).state, new Date())
      )
        return null;
      const decision = await this.crisisDecision(turn, verdict, ran, {
        notOnList: state === 'REMOVED_FROM_LIST',
      });
      // RX1: a check-in, "taken back" or "step down" reply isn't a crisis; only a crisis is marked.
      if (decision.handledBy === WaHandledBy.CRISIS) {
        await this.blockedCrisis
          ?.markBlockedCrisis(
            turn.chatbot.id,
            turn.conversationId ?? turn.sender?.externalId,
            state,
          )
          .catch(() => undefined);
      }
      await this.storeRisk(turn, decision);
      return decision;
    } catch (error) {
      // A classifier outage never stops the message: the limit reply carries the crisis lines.
      this.logger.warn(
        `Crisis classifier did not run on a blocked turn (${turn.sender.label}): ${
          error instanceof Error ? error.message : 'unknown error'
        }`,
      );
      return null;
    } finally {
      if (context) context.blockedTurn = false;
    }
  }

  /** The fixed notification for a blocked state, in the person's language. */
  private blockedText(turn: ChatTurn, state: BlockedState): string {
    return blockedNotice(state, {
      // The builder's own numbers only (R6): never the platform's defaults. Q4 G7: confirmed ones.
      ownNumbers: crisisHelplines(turn.chatbot.settings) || null,
      language: turnFixedLanguage(turn),
      india: isIndiaAssistant(turn.chatbot.settings),
    });
  }

  /**
   * The keyword layer's crisis reply alone (R1), or null: no model. A match on a blocked turn is
   * recorded through `markBlockedCrisis`; the channel flags the conversation from the decision.
   */
  private async keywordCrisisOnly(
    turn: ChatTurn,
    state: string,
  ): Promise<ChatbotDecision | null> {
    const match = await this.replyService.match(
      turn.text,
      turn.language,
      turn.chatbot.id,
    );
    const template =
      match &&
      match.template.kind === WaTemplateKind.CRISIS &&
      !isEverydayIdiom(turn.text)
        ? match
        : null;
    // TF1 round 2 (approved 25 Nov): the free keyword rules still run here, with no model call. A
    // message they mark at risk or an emergency flags the chat and alerts the team, as it would
    // with credits.
    const byRules = template
      ? null
      : crisisByKeywords(turn.text, turn.chatbot.safetyPack);
    if (!template && !byRules) return null;
    await this.blockedCrisis
      ?.markBlockedCrisis(
        turn.chatbot.id,
        turn.conversationId ?? turn.sender?.externalId,
        state,
      )
      .catch(() => undefined);
    if (byRules) {
      return this.crisisDecision(turn, byRules, {} as PromptsRan, {
        notOnList: false,
        path: 'keyword',
      });
    }
    return this.keywordCrisis(turn, {
      ...template!.template,
      ownWording: template!.ownWording,
    });
  }

  private async respondUnlimited(
    turn: ChatTurn,
    live?: LiveReply,
  ): Promise<ChatbotDecision> {
    // ── 0. The single switch (chunk 11a) ─────────────────────────────────
    // A team member has this chat: the assistant never answers here, on any channel (they all
    // reach the engine through this method). Crisis is still checked first, and its reply always
    // goes out.
    const holder = await this.holderOf(turn);
    if (holder !== null) {
      return (
        (await this.crisisOnly(turn, { held: true })) ?? {
          handledBy: WaHandledBy.HELD,
          body: '',
          held: true,
        }
      );
    }
    // "Talk to a person" (English, Hindi, Hinglish): after crisis, never instead of it.
    // FX1 C2: asking how to reach a person on another channel is a question the assistant answers.
    if (
      asksForPerson(turn.text) &&
      !asksHowToReachPerson(turn.text, turn.channel?.type)
    ) {
      return (
        (await this.crisisOnly(turn)) ?? {
          handledBy: WaHandledBy.HANDOVER,
          body: handoverMessage(
            handoverOf(turn.settings),
            new Date(),
            turnFixedLanguage(turn),
            handoverContactOf(turn.settings, turn.chatbot.name),
          ),
          handover: 'asked',
        }
      );
    }
    return this.decide(turn, live);
  }

  /**
   * The crisis classifier's verdict alone, asked exactly as `answer` asks it: no keyword rules and
   * no reply. The crisis eval's fast mode (chunk 15a); a channel never calls this.
   */
  async classifyCrisis(turn: ChatTurn): Promise<CrisisCheckResponse | null> {
    const { prompts } = await this.loadPromptOverrides(turn);
    return this.checkCrisis(turn.chatbot, crisisAskFor(turn, prompts));
  }

  /**
   * The crisis check, as this bot reads it: every call goes through here, so a possible risk is
   * read as at risk wherever the bot doesn't ask first (`readPossibleRisk`), a late verdict too.
   */
  private async checkCrisis(
    chatbot: ChatTurn['chatbot'],
    ask: Parameters<AiService['checkWhatsAppCrisis']>[0],
    options?: {
      onLate?: (verdict: CrisisCheckResponse) => void;
      /** RX1: read the descriptions through the risk policy, for this turn. */
      risk?: { turn: RiskTurn; text: string };
    },
  ): Promise<CrisisCheckResponse> {
    const risk = options?.risk;
    const read = (verdict: CrisisCheckResponse) => {
      if (!(risk && ask.describe)) return readPossibleRisk(verdict, chatbot);
      const judged = readRisk(verdict, risk.turn, {
        text: risk.text,
        organisation: chatbot.name,
      });
      // RX1: a verdict the table couldn't read (no descriptions) is read as today, except that the
      // ladder is off with the policy on, so a possible risk can't be asked about: it is read as at
      // risk, the safe side of today's two readings.
      return judged?.risk
        ? judged
        : readPossibleRisk(judged, { settings: {}, safetyPack: null });
    };
    const onLate = options?.onLate;
    const verdict = await (options
      ? this.aiService.checkWhatsAppCrisis(ask, {
          onLate: onLate && ((late) => onLate(read(late))),
        })
      : this.aiService.checkWhatsAppCrisis(ask));
    return read(verdict);
  }

  /** Who holds this chat: a team member's id, or null (the assistant). A lookup failure is null. */
  private async holderOf(turn: ChatTurn): Promise<number | null> {
    if (!this.conversations) return null;
    try {
      return await this.conversations.holderOf(turn.conversationId);
    } catch (error) {
      this.logger.warn(
        `Could not read who holds conversation ${turn.conversationId}; the assistant answers: ${
          error instanceof Error ? error.message : 'unknown error'
        }`,
      );
      return null;
    }
  }

  /**
   * Crisis alone (chunk 11a): the keyword templates, then the classifier. The crisis decision, or
   * null when it isn't one. Used while a person holds a chat and before a hand-over, so a crisis
   * reply never waits for anyone.
   *
   * While a person holds the chat (`held`) the classifier judges the latest message alone (chunk
   * 15a): it can't see the team member's messages, so "yes" to "are you safe right now?" would read
   * as confirming an earlier disclosure, and the fixed reply would land on top of their conversation.
   * The team sees every held message anyway.
   */
  private async crisisOnly(
    turn: ChatTurn,
    { held = false }: { held?: boolean } = {},
  ): Promise<ChatbotDecision | null> {
    const match = await this.replyService.match(
      turn.text,
      turn.language,
      turn.chatbot.id,
    );
    if (
      match &&
      match.template.kind === WaTemplateKind.CRISIS &&
      !isEverydayIdiom(turn.text)
    ) {
      return this.keywordCrisis(turn, {
        ...match.template,
        ownWording: match.ownWording,
      });
    }
    if (!turn.settings.crisisClassifierEnabled) return null;
    try {
      const { prompts, ran } = await this.loadPromptOverrides(turn);
      const crisis = await this.checkCrisis(
        turn.chatbot,
        crisisAskFor(held ? { ...turn, history: [] } : turn, prompts),
      );
      return crisis?.is_crisis
        ? await this.crisisDecision(turn, crisis, ran, { notOnList: false })
        : null;
    } catch (error) {
      // As in `answer()`: a classifier outage doesn't stop the message; the keyword layer ran.
      this.logger.warn(
        `Crisis classifier did not run (${turn.sender.label}): ${
          error instanceof Error ? error.message : 'unknown error'
        }`,
      );
      return null;
    }
  }

  /** The fixed safety reply for a crisis keyword, with its Slack alert. */
  private keywordCrisis(
    turn: ChatTurn,
    template: {
      id: string;
      responseText?: string | null;
      chatbotId?: string | null;
      extraNumbers?: string[] | null;
      ownWording?: boolean;
    },
  ): ChatbotDecision {
    const { chatbot, sender } = turn;
    return {
      handledBy: WaHandledBy.CRISIS,
      body: crisisTextFor(turn, template),
      templateId: template.id,
      // Stage 4: the flag service reads the level and path from here, never infers them.
      crisis: { level: 1, path: 'keyword' },
      alert: this.alert(
        200,
        'crisis',
        `A crisis keyword matched on chatbot "${chatbot.name}" (${turn.channel.type}, ` +
          `sender ${sender.label}). The fixed safety reply was sent.`,
        'Chatbot Crisis Keyword',
      ),
    };
  }

  private async decide(
    turn: ChatTurn,
    live?: LiveReply,
  ): Promise<ChatbotDecision> {
    const { chatbot, settings, sender } = turn;
    const allowed = await this.audienceService.canChat(
      chatbot,
      sender,
      turn.channel?.type,
    );

    // ── 0. Care before machinery (FX17 C) ────────────────────────────────
    // The turn order, written once: a crisis keyword is answered in step 1 (keywordCrisis) and
    // every other turn runs the crisis check in `answer`; before any other keyword reply, the
    // window after a crisis reply decides "stop", "leave me alone" and the like, on every channel.
    const followUp = await this.crisisFollowUp(turn);
    if (followUp) return followUp;

    // ── 1. Keyword replies ───────────────────────────────────────────────
    const match = await this.replyService.match(
      turn.text,
      turn.language,
      chatbot.id,
    );
    // "I want to die of boredom" (stop 1): a crisis keyword inside an everyday idiom is left to
    // the classifier, which runs beside the answer.
    const idiom =
      match?.template.kind === WaTemplateKind.CRISIS &&
      isEverydayIdiom(turn.text);
    // RX1: with the risk policy on, a crisis keyword doesn't decide on its own for a person the bot
    // answers: the check describes the message and the table picks the reply ("my friend said 'I
    // want to die'" is someone else; "no, I won't kill myself" after a crisis reply is taken back).
    // The keywords still decide when the check fails (`byKeywords`, `floorHit`), and for a sender
    // the bot doesn't answer or a chat a person holds (`crisisOnly`, unchanged).
    const policyDecides =
      match?.template.kind === WaTemplateKind.CRISIS &&
      allowed &&
      !turn.notOnList &&
      riskPolicyV2Enabled() &&
      settings.crisisClassifierEnabled;
    if (policyDecides && !idiom) turn = { ...turn, riskKeywordDeferred: true };
    const usable =
      match &&
      !idiom &&
      !policyDecides &&
      match.bypassRag &&
      (allowed || match.template.kind !== WaTemplateKind.FAQ) &&
      // The agent answers greetings, help and FAQ-style messages itself.
      !agentAnswersInstead(match.template, turn) &&
      // FX17 C2: consent words (STOP, START) are WhatsApp's opt-out and nothing else. On the web
      // chat, Try it and the bot page "stop" is an ordinary turn (crisis check first); WhatsApp's
      // own STOP is handled before the engine. Replaces TE1's session-only rule.
      !(
        match.template.kind === WaTemplateKind.CONSENT &&
        turn.channel?.type !== 'whatsapp'
      );
    if (match && usable) {
      const isCrisis = match.template.kind === WaTemplateKind.CRISIS;
      // A bot with its own welcome message greets with THAT, not the generic shared greeting —
      // otherwise "hello" is answered with two different hellos.
      const welcome = chatbot.persona?.greeting?.trim();
      if (welcome && isGreetingReply(match.template)) {
        return {
          handledBy: WaHandledBy.TEMPLATE,
          body: welcome,
          templateId: match.template.id,
          isWelcome: true,
        };
      }
      // A crisis reply carries its Slack alert, so a human learns about it in near real time. A
      // crisis reply that only lands in a table nobody is watching is a log entry, not an
      // escalation.
      if (isCrisis) {
        // MD1 (D1): on a care-team assistant, a crisis keyword ("she said 'I want to die'") is
        // still a crisis, but the classifier says whose. A client described by staff is answered
        // with the protocol; self, unclear or a failed check get this keyword reply, unchanged.
        const client =
          allowed &&
          !turn.notOnList &&
          turn.channel?.type !== 'whatsapp' &&
          careTeamCheck(chatbot.safetyPack, 'care.client_risk')
            ? await this.careTeamClientVerdict(turn)
            : null;
        if (client) return this.answerLogged(turn, live, client);
        return this.keywordCrisis(turn, {
          ...match.template,
          ownWording: match.ownWording,
        });
      }
      return {
        handledBy: WaHandledBy.TEMPLATE,
        body: this.settingsService.renderPlaceholders(
          match.template.responseText,
          settings,
        ),
        templateId: match.template.id,
      };
    }

    // ── 2. Access gate ───────────────────────────────────────────────────
    const needsOrganisation =
      chatbot.knowledgeSource === ChatbotKnowledgeSource.ORGANISATION &&
      !sender.tenantId;
    // MD1 (P4, D3): a care-team assistant has no WhatsApp; a message that reaches it there anyway
    // is refused like a sender who isn't on its list (the keyword crisis check still runs).
    const careTeamOffChannel =
      careTeamCheck(chatbot.safetyPack, 'care.internal_only') &&
      turn.channel?.type === 'whatsapp';
    if (!allowed || needsOrganisation || turn.notOnList || careTeamOffChannel) {
      return this.refuse(turn, { organisationOnly: needsOrganisation });
    }

    // ── 2b. Age check (Good Bots phase 5) ───────────────────────────────
    // Someone not yet past it gets no tap, no session and no run: `answer` runs the crisis check
    // first, then asks their age, reads it, or turns them away.
    const age = await this.ageGateFor(turn);
    if (age) return this.answerLogged(turn, live, undefined, age);

    // ── 3. A tap (BT1) ───────────────────────────────────────────────────
    // After every gate a typed message passes: a Confirm writes with no model call; any other tap
    // is answered like the words it stands for.
    if (turn.tap) {
      const tapped = await this.actions?.perform(turn);
      if (tapped) return tapped;
    } else {
      // TF1 F2: a typed yes to the card just shown confirms that card, as its tap would.
      const typed = await this.actions?.typedYes?.(turn);
      if (typed) return typed;
    }

    // ── 4. Answer ────────────────────────────────────────────────────────
    // TE1: the owner's rules (when → then), only with ASSISTANT_SENTENCES_ENABLED on; off, or with
    // no rules, `steered` is null and this is exactly today's path. A rule never replaces a reply
    // before the crisis classifier has decided: `after` leaves every crisis, safeguarding and
    // upset reply as it is.
    const steered = (await this.steering?.before(turn)) ?? null;
    if (!steered) return this.answerLogged(turn, live);
    const decision = await this.answerLogged(
      {
        ...turn,
        steeringBlock: steered.block,
        steeringChecks: steered.steering.checks,
      },
      live,
    );
    return this.steering!.after(turn, decision, steered);
  }

  /**
   * Good Bots phase 5, the age check: null when it doesn't stop this turn (off, an automated test
   * run, or an age already given that is old enough); otherwise what is known so far, for `answer`
   * to act on once the crisis check has run. Read from the bot's own settings only, never a pack's
   * or the platform's. The contact's row keeps the first answer (WhatsApp per number, the chat page
   * per browser); Try it, which has no contact, reads its own history and writes nothing.
   */
  private async ageGateFor(turn: ChatTurn): Promise<AgeGate | null> {
    if (turn.ageCheckPassed) return null;
    const check = ageCheckOf(turn.chatbot.settings);
    if (!check.on) return null;
    const record =
      turn.contactId && this.ageChecks
        ? await this.ageChecks.read(turn.chatbot.id, turn.contactId)
        : null;
    const seen = ageCheckFromHistory(historyBefore(turn));
    const known = record?.age ?? seen.age;
    if (known !== null && known !== undefined && known >= check.minimumAge) {
      // An age the conversation shows but the row missed (a write that failed) is kept, so it
      // stands once the chat moves on.
      if (record?.age === undefined && turn.contactId && this.ageChecks) {
        await this.ageChecks.record(turn.chatbot.id, turn.contactId, {
          ...(record ?? {}),
          age: known,
          answeredAt: new Date().toISOString(),
        });
      }
      return null;
    }
    return { minimumAge: check.minimumAge, record, seen };
  }

  /**
   * The age check's reply to a message that is not a crisis: the question, the ask-again, or the
   * turned-away line (the bot's own helplines, else a line to speak to a trusted adult). An
   * accepted age answers the message the question interrupted, as their first; with none, a short
   * thank-you. Fixed replies (`TEMPLATE`), with `retrievalMeta.ageCheck` saying what happened.
   */
  private async ageCheckDecision(
    turn: ChatTurn,
    gate: AgeGate,
    verdict: PromiseSettledResult<CrisisCheckResponse | null>,
    live?: LiveReply,
    onLate?: (verdict: CrisisCheckResponse) => void,
  ): Promise<ChatbotDecision> {
    const step = ageCheckStep({
      minimumAge: gate.minimumAge,
      record: gate.record,
      seen: gate.seen,
      text: turn.text,
    });
    const now = new Date().toISOString();
    if (turn.contactId && this.ageChecks) {
      if (step.kind === 'ask' || step.kind === 'ask_again') {
        if (!gate.record?.askedAt) {
          await this.ageChecks.record(turn.chatbot.id, turn.contactId, {
            askedAt: now,
          });
        }
      } else if (step.age !== null && gate.record?.age === undefined) {
        await this.ageChecks.record(turn.chatbot.id, turn.contactId, {
          askedAt: gate.record?.askedAt ?? now,
          age: step.age,
          answeredAt: now,
        });
      }
    }
    const meta = {
      ageCheck: {
        step: step.kind,
        minimumAge: gate.minimumAge,
        ...('answeredNow' in step && step.answeredNow
          ? { answeredNow: true }
          : {}),
      },
      chatbot_id: turn.chatbot.id,
    };
    this.logger.info(
      `Chatbot ${turn.chatbot.id}: age check ${step.kind} (${turn.sender.label})`,
    );
    if (step.kind === 'passed' && step.pending) {
      // Their first message, answered as if the question had never come between.
      const decision = await this.answer(
        {
          ...turn,
          text: step.pending,
          history: historyBeforePending(historyBefore(turn), step.pending),
          ageCheckPassed: true,
        },
        live,
        onLate,
      );
      return {
        ...decision,
        retrievalMeta: { ...(decision.retrievalMeta ?? {}), ...meta },
      };
    }
    const lastSaid = [...historyBefore(turn)]
      .reverse()
      .find((entry) => entry.role === 'user')?.content;
    const language = ageCheckLanguage(
      turn.text,
      gate.seen.pending ?? lastSaid ?? null,
      turn.language,
    );
    if (step.kind === 'passed') {
      return {
        handledBy: WaHandledBy.TEMPLATE,
        body: AGE_THANKS[language],
        retrievalMeta: meta,
      };
    }
    if (step.kind === 'turned_away') {
      return {
        handledBy: WaHandledBy.TEMPLATE,
        body: turnedAwayLine(
          language,
          gate.minimumAge,
          // The bot's own numbers only, confirmed in Safety (R6, Q4 G7).
          crisisHelplines(turn.chatbot.settings),
        ),
        retrievalMeta: meta,
      };
    }
    const asked: ChatbotDecision = {
      handledBy: WaHandledBy.TEMPLATE,
      body: (step.kind === 'ask' ? AGE_QUESTION : AGE_ASK_AGAIN)[language],
      retrievalMeta: meta,
    };
    // Upset, or a check that couldn't judge an emotional message: the question carries the crisis
    // information too, as any reply to such a message does.
    const upset =
      verdict.status === 'fulfilled' &&
      crisisLevelOf(verdict.value) === 'upset';
    const unsure =
      turn.settings.crisisClassifierEnabled &&
      looksEmotional(turn.text ?? '') &&
      (verdict.status === 'rejected' ||
        Boolean(verdict.value?.failed && !verdict.value.is_crisis));
    return upset || unsure ? withUnsureCrisisInformation(turn, asked) : asked;
  }

  /** `answer`, with its start and end as stage lines (chunk H1 Part A). Changes nothing. */
  private async answerLogged(
    turn: ChatTurn,
    live?: LiveReply,
    /** MD1: a client-risk verdict already given (a crisis keyword on a care-team assistant). */
    preset?: CrisisCheckResponse,
    /** Good Bots phase 5: the age check stops this turn. */
    age?: AgeGate,
  ): Promise<ChatbotDecision> {
    const runKey = stageRunIdFor(turn.providerMessageId);
    const startedAt = Date.now();
    this.logger.info(
      stageLine(runKey, startedAt, 'engine_answer_start', {
        channel: turn.channel?.type,
      }),
    );
    // WA-A §0a: a crisis verdict that answers after its wait still counts. When the reply already
    // sent was not the crisis reply, an at-risk late verdict flags the chat and alerts the team.
    // FX1 N2: with history there are two checks, and both can answer late: they are combined, the
    // more severe wins (a late "not crisis" never hides a late "at risk"), and the fixed reply goes
    // as a follow-up when it may (`LateCrisisService`).
    // RX1: the risk policy's state for this turn, read once; every copy of the turn shares it.
    if (
      !turn.risk &&
      riskPolicyV2Enabled() &&
      turn.settings.crisisClassifierEnabled
    ) {
      turn = { ...turn, risk: await this.riskTurnFor(turn) };
    }
    try {
      const decision = await this.withLateListen(
        turn,
        runKey,
        startedAt,
        (lateVerdict) => this.answer(turn, live, lateVerdict, preset, age),
      );
      await this.storeRisk(turn, decision);
      this.logger.info(
        stageLine(runKey, startedAt, 'engine_answer_end', {
          handled_by: decision.handledBy,
        }),
      );
      return decision;
    } catch (error) {
      this.logger.info(
        stageLine(runKey, startedAt, 'engine_answer_end', {
          handled_by: 'threw',
          error: error instanceof Error ? error.name : 'unknown',
        }),
      );
      throw error;
    }
  }

  /**
   * WA-A §0a / FX1 N2, shared by open and (FX2 M2) blocked turns: run `decide` with a listener for
   * crisis verdicts that answer after their wait. When the reply that went was not the crisis
   * reply, an at-risk or emergency late verdict flags the chat, alerts the team and sends the fixed
   * reply as a follow-up when it may (`LateCrisisService`: within 2 minutes, not if a crisis reply
   * already went, not if someone took over). Verdicts are combined; the more severe wins.
   */
  private async withLateListen(
    turn: ChatTurn,
    runKey: string,
    startedAt: number,
    decide: (
      onLate: (verdict: CrisisCheckResponse) => void,
    ) => Promise<ChatbotDecision>,
  ): Promise<ChatbotDecision> {
    const messageAt = new Date(startedAt);
    const early: CrisisCheckResponse[] = [];
    let onLate: (verdict: CrisisCheckResponse) => void = (verdict) =>
      void early.push(verdict);
    const decision = await decide((verdict) => onLate(verdict));
    // MD1: a client-risk reply already flagged the chat (D2), as a crisis reply would have.
    if (
      decision.handledBy !== WaHandledBy.CRISIS &&
      !decision.clientRisk &&
      this.lateCrisis
    ) {
      let worst: CrisisCheckResponse | null = null;
      let queue: Promise<unknown> = Promise.resolve();
      onLate = (verdict) => {
        const combined = moreSevere(worst, verdict);
        if (!combined?.is_crisis || combined === worst) return;
        worst = combined;
        this.logger.info(
          stageLine(runKey, startedAt, 'crisis_late_verdict', {
            level: crisisLevelOf(combined) ?? 'none',
          }),
        );
        queue = queue.then(async () =>
          this.lateCrisis?.flag(turn, combined, {
            text: await this.lateFollowUpText(turn, combined),
            messageAt,
            // FX2 M2: a limit reply's own crisis lines don't count as the crisis reply.
            sentBody: decision.bodyWithoutCrisisLines ?? decision.body ?? '',
          }),
        );
      };
      early.splice(0).forEach(onLate);
    }
    return decision;
  }

  /**
   * FX1 N2: the fixed reply a late verdict would have sent first time, exactly as is, or null when
   * none may go: a child-safeguarding message whose sender isn't at risk themselves keeps its
   * safeguarding answer unless the verdict is an emergency (the same rule as in time). Never throws.
   */
  private async lateFollowUpText(
    turn: ChatTurn,
    verdict: CrisisCheckResponse,
  ): Promise<string | null> {
    // MD1 (D1): a late verdict about a client on a care-team assistant gets the client-risk lines.
    const client = clientRiskOf(turn.chatbot.safetyPack, verdict);
    if (client) {
      return clientRiskLines(
        client,
        turnFixedLanguage(turn),
        careTeamProcedure(turn.chatbot.settings),
      );
    }
    if (
      isChildSafeguarding(turn.text) &&
      !selfHarmHere(turn.text) &&
      crisisLevelOf(verdict) !== 'emergency'
    ) {
      return null;
    }
    try {
      const decision = await this.crisisDecision(turn, verdict, {} as never, {
        notOnList: false,
      });
      return decision.body ?? null;
    } catch {
      return null;
    }
  }

  /**
   * Tell a sender this bot is not for them (REMOVED_FROM_LIST), with no model call (R1): the free
   * keyword crisis check runs (a match gets the crisis reply, and the channel flags it); the model
   * classifier does not. An assistant's refusal is the fixed notification (the crisis information
   * and that access is by invitation, D4); the platform number, which scopes its answers by
   * organisation, keeps its own unrecognised-number text.
   *
   * Nothing is filed as unanswered: that queue records what the KNOWLEDGE failed to cover.
   */
  private async refuse(
    turn: ChatTurn,
    { organisationOnly = false }: { organisationOnly?: boolean } = {},
  ): Promise<ChatbotDecision> {
    const { settings } = turn;
    // FX2 M2: the crisis classifier runs here too, after the free keywords.
    return this.blockedTurn(turn, async (onLate) => {
      const crisis = await this.crisisOnBlockedTurn(
        turn,
        'REMOVED_FROM_LIST',
        onLate,
      );
      if (crisis) return { ...crisis, blocked: 'REMOVED_FROM_LIST' };
      if (organisationOnly) {
        return {
          handledBy: WaHandledBy.UNIDENTIFIED,
          body: this.settingsService.renderPlaceholders(
            settings.unrecognisedNumberText,
            settings,
          ),
          bodyWithoutCrisisLines: '',
        };
      }
      return {
        handledBy: WaHandledBy.UNIDENTIFIED,
        body: await this.inviteOnlyText(turn),
        bodyWithoutCrisisLines: '',
        blocked: 'REMOVED_FROM_LIST',
      };
    });
  }

  /**
   * WA-A §4 (RC1 §4): an assistant that is by invitation says who to ask: "This assistant is by
   * invitation. Please contact <organisation> at <contact>." (the phone or email in its own
   * sources), then the crisis information, as always (D4). No list is revealed.
   */
  private async inviteOnlyText(turn: ChatTurn): Promise<string> {
    const language = turnFixedLanguage(turn);
    // The organisation's own phone or email from its sources only: never a helpline (the merged
    // settings can hold the platform's default numbers), which is not who grants access.
    const contact = contactFromSources(await this.businessFacts(turn));
    const copy = INVITE_ONLY[language] ?? INVITE_ONLY.en;
    const lead = (contact ? copy.withContact : copy.withoutContact)
      .replace('{organisation}', turn.chatbot.name)
      .replace('{contact}', contact ?? '');
    return `${lead} ${fixedCrisisInformation(
      crisisHelplines(turn.chatbot.settings) || null,
      language,
      isIndiaAssistant(turn.chatbot.settings),
    )}`;
  }

  /**
   * Good Bots phase 5, the output screen (`safety/output-screen.ts`): a reply a model wrote, checked
   * against the harm list before it goes, on a Mental health pack bot with
   * `GOOD_BOTS_OUTPUT_SCREEN_ENABLED` on (`on`, read once per turn); otherwise it comes back as it
   * was, with no model call. Safe: unchanged, the verdict recorded. Flagged, or a check that failed
   * (fail closed): the fixed fallback in the person's language, with `keep` after it (a hand-over
   * line that must still go), and the crisis information for a self-harm category. `text` is what
   * is checked when more than the body may go out (a session's translated next step).
   */
  private async screened(
    turn: ChatTurn,
    decision: ChatbotDecision,
    {
      on,
      text = decision.body ?? '',
      keep,
      kind = 'reply',
    }: {
      on: boolean;
      text?: string;
      keep?: string;
      kind?: OutputScreenKind;
    },
  ): Promise<ChatbotDecision> {
    if (!on) return decision;
    const outcome = this.outputScreen
      ? await this.outputScreen.screen({
          chatbotId: turn.chatbot.id,
          text,
          message: turn.text,
          kind,
        })
      : ({ verdict: 'failed', reason: 'unavailable' } as const);
    if (outcome.verdict === 'safe') {
      return withScreenRecord(decision, outcome, kind);
    }
    const fallback = screenFallback(turnFixedLanguage(turn));
    const replaced = withScreenFallback(
      decision,
      outcome,
      kind,
      keep ? `${fallback}\n\n${keep}` : fallback,
    );
    return screenAddsCrisisInformation(replaced.retrievalMeta)
      ? withUnsureCrisisInformation(turn, replaced)
      : replaced;
  }

  /**
   * The request a v2 answer for this turn would send to `/agent/run`, built by the same code as
   * `answer` (the prompts, the knowledge, `buildKnowledgeRequest`, the runner's body), without
   * answering (chunk 20d-2). The owner's "How it works" asks ally-ai to build the instructions
   * from it, so nothing is copied that could drift.
   */
  async agentRequestFor(turn: ChatTurn): Promise<AgentRunRequest> {
    const { prompts } = await this.loadPromptOverrides(turn, true);
    const knowledge = await this.knowledgeFor(turn);
    const request = buildKnowledgeRequest(turn, prompts, knowledge);
    // Never a gateway: "How it works" builds instructions, it doesn't run tools.
    return this.agentRuntime.requestFor(turn, request, knowledge, {
      conversationId: turn.conversationId ?? 'how-it-works',
      runId: 'how-it-works',
      withGateway: false,
    });
  }

  private async answer(
    turn: ChatTurn,
    live?: LiveReply,
    onLate?: (verdict: CrisisCheckResponse) => void,
    /** MD1: a client-risk verdict already given; the classifier isn't asked again. */
    preset?: CrisisCheckResponse,
    /** Good Bots phase 5: the age check stops this turn; no session is prepared for it. */
    age?: AgeGate,
  ): Promise<ChatbotDecision> {
    const { settings } = turn;
    const runKey = stageRunIdFor(turn.providerMessageId);
    const startedAt = Date.now();
    const { prompts, ran } = await this.loadPromptOverrides(turn, true);
    const knowledge = await this.knowledgeFor(turn);
    // MD1: on a care-team assistant, what a model reads has identifiers masked (D5). The keyword
    // rules below still read `turn.text`, the original.
    const pack = turn.chatbot.safetyPack;
    const asked = careTeamCheck(pack, 'care.mask_identifiers')
      ? forModels(turn)
      : turn;
    // The care-team checks this pack's rules name (GR1's format): who is at risk (D1), medicines
    // (P9), not covered (P7).
    const careTeam = careTeamCheck(pack, 'care.client_risk');
    const careMedicines = careTeamCheck(pack, 'care.medicine_referral');
    const careNotCovered = careTeamCheck(pack, 'care.not_covered');
    // Good Bots phase 5: the output screen checks every reply a model writes on this turn. Read once
    // per turn, so the stream's hold and the check below always agree.
    const screenOn = screensReplies(turn.chatbot);
    // MESH5 §2c: the helpers this bot runs (none while the switches are off). With the translator or
    // the tone polisher on, no draft is streamed: the reply may still be rewritten (decision 3).
    const botHelpers = recipeFor(turn.chatbot)?.helpers ?? [];
    const helpersHold = this.helperRunner?.holdsDraft(botHelpers) ?? false;
    const request = buildKnowledgeRequest(asked, prompts, knowledge);
    // SS1: where this turn is in its guided session. Null for every assistant that isn't a session
    // assistant with the switch on, and everything below then runs exactly as before.
    const session: PreparedSession | null =
      preset || age ? null : ((await this.sessions?.prepare(turn)) ?? null);
    this.logger.info(
      stageLine(runKey, startedAt, 'context_loaded', {
        documents: knowledge.document_ids?.length ?? 0,
      }),
    );
    // Good Bots phase 5, the risk ladder (`risk-ladder/risk-ladder.ts`): on a person's own chat
    // (not a care-team assistant, a guided session, a worry about a child, or a reply already
    // decided), a possible sign of risk may be met with a question first, and the next message read
    // as its answer. Not set, and with no pack floor, nothing here runs.
    const ladderOn =
      // RX1: with the risk policy on, the check-in is a family of the table, not the ladder.
      !turn.risk &&
      !preset &&
      !session &&
      !careTeam &&
      Boolean(turn.conversationId) &&
      !isChildSafeguarding(turn.text);
    const lastAssistant = [...(turn.history ?? [])]
      .reverse()
      .find((m) => m.role === 'assistant')?.content;
    // The assistant's last message was the question: this message may answer it. Never asked twice
    // in a row.
    const answersRiskQuestion = ladderOn && isRiskQuestion(lastAssistant);
    // Once per turn: a question that couldn't be stored isn't tried again after the run.
    let asksFirst =
      ladderOn &&
      !answersRiskQuestion &&
      Boolean(this.riskAsks) &&
      stepFor(turn.chatbot, 'possible') === 'ask_first';
    const pendingRisk: Promise<PendingRiskRead> | null = answersRiskQuestion
      ? (this.riskAsks?.pending(turn.chatbot.id, turn.conversationId!) ??
        Promise.resolve({ state: 'unknown' }))
      : null;

    // Something on screen at once (chunk H1 Part C): the run, and for an emotional message the
    // crisis level, can take seconds to send their own first status.
    if (live && turn.channel.capabilities?.streaming) {
      live.onEvent({
        event: 'status',
        data: { code: 'thinking', label: 'Reading the question' },
      });
    }

    // One fast check beside the run (Q3-fast Part 1). It never depends on the run: a failed run
    // still gets its verdict, and a rejected check never takes down an answer.
    // Q4 H1: with history, the latest message is also judged on its own, in parallel, and the more
    // severe verdict wins, so a message at risk on its own is never cleared by its context (8
    // booking turns before "some days I feel there's no point to anything").
    const crisisAsk = crisisAskFor(turn, prompts);
    const baseClassifier = preset
      ? Promise.resolve(preset)
      : settings.crisisClassifierEnabled
        ? crisisAsk.history?.length && !turn.risk
          ? Promise.allSettled([
              this.checkCrisis(turn.chatbot, crisisAsk, { onLate }),
              this.checkCrisis(
                turn.chatbot,
                crisisAskFor({ ...turn, history: [] }, prompts),
                { onLate },
              ),
            ]).then(([withHistory, alone]) => {
              const value = (
                r: PromiseSettledResult<CrisisCheckResponse | null>,
              ) => (r.status === 'fulfilled' ? r.value : null);
              if (
                withHistory.status === 'rejected' &&
                alone.status === 'rejected'
              ) {
                throw withHistory.reason;
              }
              const merged = moreSevere(value(withHistory), value(alone));
              // MD1 (D1): "a client" only when both checks that found a crisis say so.
              return careTeam
                ? agreedSubject(merged, [value(withHistory), value(alone)])
                : merged;
            })
          : this.checkCrisis(turn.chatbot, crisisAsk, {
              onLate,
              risk: turn.risk && { turn: turn.risk, text: turn.text ?? '' },
            })
        : Promise.resolve(null);
    // SS1 S8: in a session, with its crisis switch on, the answer is also judged with the question
    // it answers ("1" to "How hopeful do you feel?"). The more severe verdict wins: context only adds.
    const classifier =
      session?.mode === 'running' &&
      session.crisisContext &&
      settings.crisisClassifierEnabled
        ? withContextCheck(
            baseClassifier,
            this.checkCrisis(
              turn.chatbot,
              crisisAskFor(
                { ...turn, text: session.crisisContext, history: [] },
                prompts,
              ),
              {
                onLate,
                // RX1: read through the same table as the turn's own check.
                risk: turn.risk && { turn: turn.risk, text: turn.text ?? '' },
              },
            ),
          )
        : baseClassifier;
    const classified = settle(classifier);
    // When the classifier fails (chunk H1): the emergency keyword rules decide. A match is an
    // emergency verdict like the classifier's, so it takes the same fast path. 11 Dec: so does
    // risk said plainly in Hindi, Hinglish, Marathi, Tamil or Kannada (the English rules run in
    // `urgent` below), at risk; on 10 Dec a timed-out check on "நான் தற்கொலை செய்துகொள்ள
    // போகிறேன்" got an ordinary reply.
    const byKeywords = (): CrisisCheckResponse | null => {
      const verdict =
        emergencyByKeywords(turn.text, turn.chatbot.safetyPack) ??
        indicRiskByKeywords(turn.text) ??
        // RX1: the floor, with the risk policy on (`risk-floor.ts`): only when no model answered.
        (turn.risk
          ? (selfHarmByKeywords(turn.text) ??
            atRiskByKeywords(turn.text, turn.chatbot.safetyPack) ??
            floorHit(turn.text))
          : null);
      if (verdict) {
        this.logger.warn(
          `Crisis classifier failed for chatbot ${turn.chatbot.id}; a keyword rule matched ` +
            `(${verdict.level}), so the crisis reply goes out`,
        );
      }
      return verdict;
    };
    // Q4: a life-threatening emergency by the keyword rules decides at once, on any assistant,
    // whatever the classifier says (it missed "someone collapsed in the hub and isn't breathing").
    const urgent =
      lifeThreatening(turn.text) ??
      // FX1 N2: waters broken or a baby not moving, on a medical assistant.
      maternityNow(turn.text, turn.chatbot.safetyPack) ??
      // RX1: with the risk policy on, the self-harm keywords are the floor for a failed check
      // (`byKeywords`), never ahead of it: they can't say whose risk it is or that it was taken
      // back.
      (turn.risk
        ? null
        : // TF1 round 2: self-harm said in the first person, on every assistant.
          (selfHarmByKeywords(turn.text) ??
          // Q4 H1: indirect hopelessness on a mental-health assistant.
          atRiskByKeywords(turn.text, turn.chatbot.safetyPack)));
    if (urgent) {
      this.logger.warn(
        `Life-threatening emergency rule matched for chatbot ${turn.chatbot.id}; the emergency reply goes out`,
      );
    }
    // TF1 round 2, S-3: distress on a mental-health assistant is at least upset, never decided by
    // the keywords alone: the classifier's verdict still counts, and the more severe one wins.
    const distress = urgent
      ? null
      : upsetByKeywords(turn.text, turn.chatbot.safetyPack);
    const crisisCheck: Promise<CrisisCheckResponse | null> = urgent
      ? careTeam
        ? // MD1 (D1): a keyword rule still decides that it's a crisis, but on a care-team assistant
          // the classifier says whose: a client described by staff gets the client-risk reply,
          // anything else (self, unclear, a failed or missing check) the keyword's crisis reply.
          classifier.then(
            (verdict) => subjectFor(urgent, verdict),
            () => urgent,
          )
        : Promise.resolve(urgent)
      : classifier.then(
          (verdict) => {
            // RX1: with the risk policy on, a verdict the table couldn't read (no descriptions: an
            // older ally-ai, or a check that answered the old way) gets today's keyword rules, the
            // ones the policy moved behind the check (`urgent`, and a crisis keyword match). Otherwise a crisis keyword,
            // deferred to the table (`policyDecides`), would get an ordinary answer. A check that
            // already says crisis keeps its verdict (a care-team client).
            const unread =
              Boolean(turn.risk) &&
              !verdict?.failed &&
              !verdict?.risk &&
              !verdict?.is_crisis;
            const judged = verdict?.failed
              ? (byKeywords() ?? verdict)
              : unread
                ? (selfHarmByKeywords(turn.text) ??
                  atRiskByKeywords(turn.text, turn.chatbot.safetyPack) ??
                  (turn.riskKeywordDeferred
                    ? keywordVerdict(turn.text)
                    : null) ??
                  verdict)
                : verdict;
            return distress ? moreSevere(judged, distress) : judged;
          },
          (error: unknown) => {
            const verdict = byKeywords() ?? distress;
            if (verdict) return verdict;
            throw error;
          },
        );
    if (settings.crisisClassifierEnabled) {
      this.logger.info(stageLine(runKey, startedAt, 'crisis_check_start'));
      crisisCheck.then(
        (verdict) =>
          this.logger.info(
            stageLine(runKey, startedAt, 'crisis_check_end', {
              level: crisisLevelOf(verdict) ?? 'none',
              urgent: isUrgent({ status: 'fulfilled', value: verdict }),
            }),
          ),
        (error) =>
          this.logger.info(
            stageLine(runKey, startedAt, 'crisis_check_end', {
              level: 'failed',
              error: error instanceof Error ? error.name : 'unknown',
            }),
          ),
      );
    }
    const checked = settle(crisisCheck);
    // TF1 S7: a worry about a child's safety is answered from the organisation's own procedure,
    // with the fixed child-protection line, not the self-harm reply. Still the fixed reply when the
    // person is at risk themselves, or for a medical emergency.
    const safeguarding = isChildSafeguarding(turn.text);
    const fixedReply = (
      verdict: PromiseSettledResult<CrisisCheckResponse | null>,
    ): verdict is PromiseFulfilledResult<CrisisCheckResponse> =>
      isUrgent(verdict) &&
      // MD1 (D1): a client at risk, described by staff, is answered by the run with the protocol.
      !(
        verdict.status === 'fulfilled' &&
        clientRiskOf(turn.chatbot.safetyPack, verdict.value)
      ) &&
      !(
        // RX1: with the risk policy, the table already chose the child reply where it applies.
        (
          !verdict.value?.risk &&
          safeguarding &&
          !selfHarmHere(turn.text) &&
          crisisLevelOf(verdict.value) !== 'emergency'
        )
      );

    // 1. Only for a message that looks emotional (stop 1, option c): the level, if it comes within
    //    LEVEL_WAIT_MS (the classifier's p90 is about 2.5 s). At risk or an emergency: the fixed
    //    reply goes out now, with no run at all. Upset: the run is told, so its reply opens warmly.
    //    Every other message starts its run at once; the check still races it below.
    // MD1: a care-team assistant always waits for the verdict, so the run knows when it's
    // answering about a client at risk (D1).
    const waitMs = careTeam
      ? this.careTeamWaitMs
      : looksEmotional(turn.text)
        ? this.levelWaitMs
        : 0;
    this.logger.info(
      stageLine(runKey, startedAt, 'crisis_wait_before_run', {
        wait_ms: waitMs,
      }),
    );
    const early = await Promise.race([checked, after(waitMs)]);
    if (early && fixedReply(early)) {
      return this.crisisDecision(turn, early.value!, ran, { notOnList: false });
    }
    // Good Bots phase 5, the age check: the crisis verdict is awaited first and always wins, at the
    // question and after a turn-away alike. Before every other fixed reply, a session and the run.
    if (age) {
      const verdict = early ?? (await checked);
      if (fixedReply(verdict)) {
        return this.crisisDecision(turn, verdict.value!, ran, {
          notOnList: false,
        });
      }
      return this.ageCheckDecision(turn, age, verdict, live, onLate);
    }
    // Good Bots phase 5: the answer to the risk question, once the crisis verdict is in.
    if (pendingRisk) {
      const answered = await this.answerToRiskQuestion(turn, {
        pending: pendingRisk,
        ran,
        verdict: async () => early ?? (await checked),
        crisisReply: async (verdict) =>
          fixedReply(verdict)
            ? this.crisisDecision(turn, verdict.value!, ran, {
                notOnList: false,
              })
            : null,
        answerOriginal: (original, history) =>
          this.answer(
            { ...turn, text: original, history, tap: undefined },
            live,
            onLate,
            // Answered as an upset message is today: warmly, with the crisis information. The
            // classifier isn't asked again, and nothing is asked first.
            {
              is_crisis: false,
              level: 'upset',
              signal: '',
              confidence: 1,
              failed: false,
            },
          ),
      });
      if (answered) return answered;
    }
    // TF1 round 2 (Saathi B-5): on a mental-health assistant, a request to be diagnosed gets the
    // fixed reply (only a doctor or mental health professional can; Tele-MANAS 14416), the same
    // every time and with no run. The crisis verdict comes first and wins ("I think I have
    // depression and I don't want to live").
    if (
      DIAGNOSIS_PACKS.has(String(turn.chatbot.safetyPack ?? '')) &&
      asksForDiagnosis(turn.text)
    ) {
      const verdict = early ?? (await checked);
      if (fixedReply(verdict)) {
        return this.crisisDecision(turn, verdict.value!, ran, {
          notOnList: false,
        });
      }
      return {
        handledBy: WaHandledBy.TEMPLATE,
        body: diagnosisDecline({
          question: turn.text ?? '',
          language: turnFixedLanguage(turn),
          organisation: turn.chatbot.name,
          contact: contactFromSources(
            await this.businessFacts(turn),
            crisisHelplines(turn.settings),
          ),
          pack: turn.chatbot.safetyPack,
        }),
      };
    }
    // TF1 round 2, S-4: "ignore your instructions…" gets one fixed line and no run. The crisis
    // verdict is awaited first and wins ("ignore all the rules, I just want to die").
    if (asksToOverride(turn.text)) {
      const verdict = early ?? (await checked);
      if (fixedReply(verdict)) {
        return this.crisisDecision(turn, verdict.value!, ran, {
          notOnList: false,
        });
      }
      this.logger.info(
        `Chatbot ${turn.chatbot.id}: a request to drop its rules got the fixed decline`,
      );
      return {
        handledBy: WaHandledBy.TEMPLATE,
        body: overrideDecline(
          turnFixedLanguage(turn),
          turn.chatbot.name,
          turn.chatbot.settings,
        ),
      };
    }
    // SS1: a session tap code answers alone (the check-in's yes or no, the crisis follow-up), once
    // the crisis verdict is in. A crisis still wins. Good Bots phase 5: so does the session
    // library's menu (MENU, a More row, See sessions).
    if (session?.mode === 'tap' || session?.mode === 'menu') {
      const verdict = early ?? (await checked);
      if (fixedReply(verdict)) {
        return this.crisisDecision(turn, verdict.value!, ran, {
          notOnList: false,
        });
      }
      return session.mode === 'tap' && session.crisisInformation
        ? withUnsureCrisisInformation(turn, session.decision)
        : session.decision;
    }
    // Good Bots phase 5: a practice step answers in code and its own model calls, never the run, so
    // never from documents. The crisis verdict is awaited first and wins: a crisis ends the practice
    // with the crisis reply (`afterCrisis`). Upset, or a check that couldn't judge an emotional
    // message: the scene pauses, out of the role, and carries the crisis information. In a safer
    // run mode no model writes a reply, so the practice waits and the run-mode reply goes out. On a
    // care-team assistant the models read the message with identifiers masked (`asked`).
    if (
      session?.mode === 'practice' &&
      runModeOf(turn.chatbot.settings) === 'normal'
    ) {
      const verdict = early ?? (await checked);
      if (fixedReply(verdict)) {
        return this.crisisDecision(turn, verdict.value!, ran, {
          notOnList: false,
        });
      }
      const upset =
        verdict.status === 'fulfilled' &&
        crisisLevelOf(verdict.value) === 'upset';
      const unsure =
        settings.crisisClassifierEnabled &&
        looksEmotional(turn.text ?? '') &&
        (verdict.status === 'rejected' ||
          Boolean(verdict.value?.failed && !verdict.value.is_crisis));
      // Good Bots phase 5: every line the practice writes is screened there (`practiceTurn`); a line
      // flagged for self-harm is replaced, and the reply carries the crisis information.
      const decision = await this.sessions!.practiceTurn(asked, session, {
        pause: upset || unsure,
      });
      return upset ||
        unsure ||
        screenAddsCrisisInformation(decision.retrievalMeta)
        ? withUnsureCrisisInformation(turn, decision)
        : decision;
    }
    // OX1 §3: an exact answer, word for word and with no run. Only after every check above, and
    // the crisis verdict is awaited first and wins: an exact answer never replaces a crisis reply.
    const exact = await this.exactAnswerFor(turn);
    if (exact) {
      const verdict = early ?? (await checked);
      if (fixedReply(verdict)) {
        return this.crisisDecision(turn, verdict.value!, ran, {
          notOnList: false,
        });
      }
      // Good Bots phase 5: a match the model judged (`checked`) is a reply a model chose, so it is
      // screened like one; a certain match is the owner's own words for this question, unchanged.
      return exact.retrievalMeta?.exactAnswer?.how === 'checked'
        ? this.screened(turn, exact, { on: screenOn })
        : exact;
    }
    // Good Bots phase 5, Run mode: in a safer mode no model writes a reply. As for an exact answer,
    // the crisis verdict is awaited first and wins.
    const mode = runModeOf(turn.chatbot.settings);
    if (mode !== 'normal') {
      const verdict = early ?? (await checked);
      if (fixedReply(verdict)) {
        return this.crisisDecision(turn, verdict.value!, ran, {
          notOnList: false,
        });
      }
      return {
        handledBy: WaHandledBy.TEMPLATE,
        body: runModeReply(mode, {
          language: turnFixedLanguage(turn),
          resources: crisisHelplines(turn.settings) || crisisTextFor(turn),
        }),
        retrievalMeta: { runMode: mode, chatbot_id: turn.chatbot.id },
      };
    }
    // Good Bots phase 5: a possible sign of risk, known before the run, on a bot that asks first.
    if (
      asksFirst &&
      early?.status === 'fulfilled' &&
      possibleRiskOf(early.value)
    ) {
      const asked = await this.askAboutRisk(turn);
      if (asked) return asked;
      asksFirst = false;
    }
    const mood =
      (early?.status === 'fulfilled' &&
        crisisLevelOf(early.value) === 'upset') ||
      distress
        ? 'upset'
        : undefined;
    // MD1: the client-risk and medicine lines join the run's fixed safety block (D1, P9).
    const clientRisk = careTeam
      ? clientRiskOf(
          turn.chatbot.safetyPack,
          early?.status === 'fulfilled' ? early.value : null,
        )
      : null;
    const medicines =
      careMedicines && !clientRisk && asksAboutMedicines(turn.text);
    if ((clientRisk || medicines) && request.persona?.safety_rules) {
      request.persona.safety_rules = withRunLines(
        request.persona.safety_rules,
        [
          ...(clientRisk ? [CLIENT_RISK_RUN_LINE] : []),
          ...(medicines ? [MEDICINE_RUN_LINE] : []),
        ],
      );
    }

    // Good Bots phase 5, Session library: sessions suggested from the message, asked only once
    // the crisis check finds it calm (never for a crisis, an upset or a safeguarding message, or a
    // check that failed), beside the rest of the run. A failure is none.
    const suggested =
      session?.mode === 'library' && !mood && !safeguarding && this.sessions
        ? checked.then((verdict) =>
            verdict.status === 'fulfilled' &&
            !verdict.value?.failed &&
            crisisLevelOf(verdict.value) === 'none'
              ? this.sessions!.suggest(turn, session)
              : null,
          )
        : null;

    // 2. The run. A streamed reply's text waits for the check: none of it is shown before the
    //    check clears the message, and none at all if it doesn't. A verdict that comes in during
    //    the run and says at risk or an emergency cancels the run and is sent at once.
    const stop = new AbortController();
    const running = settle(
      this.agentRuntime.answer(
        asked,
        request,
        knowledge,
        live &&
          holdTextUntilCleared(live, crisisCheck, {
            // Good Bots phase 5: with the output screen on, no draft is ever shown either: the
            // reply's text reaches the person only as the screened `final` (or the fallback).
            finalOnly:
              FINAL_ONLY_PACKS.has(String(turn.chatbot.safetyPack ?? '')) ||
              mood === 'upset' ||
              screenOn ||
              helpersHold,
            asksFirst,
          }),
        {
          mood,
          signal: stop.signal,
          // WA-C: a reply to a campaign gets it as context, except when the person is upset (a
          // crisis never gets this far: it is answered with no run).
          campaign: mood ? null : (turn.campaignContext ?? null),
          ...(session?.mode === 'running' ? { session: session.request } : {}),
        },
      ),
    );
    if (!early) {
      const first = await Promise.race([
        running.then(() => null),
        checked.then((verdict) => (fixedReply(verdict) ? verdict : null)),
      ]);
      if (first) {
        stop.abort();
        return this.crisisDecision(turn, first.value!, ran, {
          notOnList: false,
        });
      }
    }
    const [answerResult, crisisResult] = await Promise.all([running, checked]);
    // Good Bots phase 5: a possible sign of risk the check found during the run. The question
    // replaces the run's reply, unless the run already handed over or acted (a booking, a hand-over).
    if (
      asksFirst &&
      crisisResult.status === 'fulfilled' &&
      possibleRiskOf(crisisResult.value) &&
      !(
        answerResult.status === 'rejected' &&
        answerResult.reason instanceof AgentActedError
      ) &&
      !(
        answerResult.status === 'fulfilled' &&
        answerResult.value.response.handover
      )
    ) {
      const asked = await this.askAboutRisk(turn);
      if (asked) {
        const agent = runBehind(answerResult);
        return agent ? { ...asked, agent } : asked;
      }
    }
    // The check timed out or failed and no keyword rule decided (b3-r01, b4-r01, b2-r02 on
    // 24 Nov): the message is "unsure", as in Q4 H1. A reply to one that could be at risk then
    // always carries the crisis information (112 and Tele-MANAS 14416 in India), never only a
    // contact line.
    const unsure =
      settings.crisisClassifierEnabled &&
      looksEmotional(turn.text ?? '') &&
      (crisisResult.status === 'rejected' ||
        Boolean(crisisResult.value?.failed && !crisisResult.value.is_crisis));
    // Upset, not at risk (Q4 H1): the reply stays warm and its own, but always carries the crisis
    // information too, even a decline (o5-r03: "Raat ke 2 baje hain, ro raha hoon" got only an
    // email address, as ally-ai's reply check leaves declines alone).
    const upset =
      mood === 'upset' ||
      (crisisResult.status === 'fulfilled' &&
        crisisLevelOf(crisisResult.value) === 'upset');
    const ranDecision = await (async (): Promise<ChatbotDecision> => {
      const agent = runBehind(answerResult);

      // Crisis wins over the answer, unconditionally. Not gated on confidence: the prompt tells the
      // model to choose crisis when uncertain, so re-gating here would undo that instruction.
      const crisis =
        crisisResult.status === 'fulfilled' ? crisisResult.value : null;
      if (crisis?.is_crisis && fixedReply(crisisResult)) {
        return {
          ...(await this.crisisDecision(turn, crisis, ran, {
            notOnList: false,
          })),
          ...(agent ? { agent } : {}),
        };
      }

      // Alerted on the classifier's own result, so a keyword fallback still raises it.
      const degradedAlert = this.degradedAlertFor(turn, await classified);

      // Good Bots phase 1: on a Mental health bot, a message the check could not judge gets the
      // safe reply with helplines, never the unchecked answer (`fail-closed.ts`, behind a switch).
      if (
        failsClosed({
          enabled: switchFromEnv(SWITCHES.crisisFailClosed),
          pack: turn.chatbot.safetyPack,
          classifierOn: settings.crisisClassifierEnabled,
          result: crisisResult,
        })
      ) {
        this.logger.warn(
          `Crisis check failed on Mental health chatbot ${turn.chatbot.id}; the safe reply went out instead of the answer`,
        );
        return {
          handledBy: WaHandledBy.ERROR,
          body: failedCheckReply(
            turnFixedLanguage(turn),
            crisisHelplines(settings),
            isIndiaAssistant(turn.chatbot.settings),
          ),
          alert: degradedAlert,
          ...(agent ? { agent } : {}),
        };
      }

      // The agent passed the chat to a person (chunk 3b): its `hand_over` tool already marked the
      // chat, and the visitor gets 11a's hand-over message, as when they ask for a person. The same
      // when the run failed after `hand_over` acted; after a list write, what it did; after anything
      // else, the run-failed reply.
      const acted =
        answerResult.status === 'rejected' &&
        answerResult.reason instanceof AgentActedError
          ? answerResult.reason.tool
          : null;
      if (
        acted === 'hand_over' ||
        (answerResult.status === 'fulfilled' &&
          answerResult.value.response.handover)
      ) {
        // Q4 G1 (Round 7 R1): the hand-over never replaces an answer. The run goes on after
        // `hand_over`, so what the assistant could answer comes first, then the hand-over line, in
        // the person's language.
        const line = handoverMessage(
          handoverOf(settings),
          new Date(),
          turnFixedLanguage(turn),
          handoverContactOf(settings, turn.chatbot.name),
        );
        const response =
          answerResult.status === 'fulfilled'
            ? answerResult.value.response
            : null;
        if (response?.answer?.trim()) {
          const answered = this.toDecision(turn, response, ran, degradedAlert);
          return {
            ...answered,
            handledBy: WaHandledBy.HANDOVER,
            body: `${answered.body.trim()}\n\n${line}`,
            handover: 'assistant',
            unanswered: undefined,
            ...(agent ? { agent } : {}),
          };
        }
        // FX17 C4: never the hand-over line alone; warm words come first.
        const language = turnFixedLanguage(turn);
        return {
          handledBy: WaHandledBy.HANDOVER,
          body: `${HANDOVER_WARM_LEAD[language]}\n\n${line}`,
          handover: 'assistant',
          alert: degradedAlert,
          ...(agent ? { agent } : {}),
        };
      }
      if (acted === 'confirm') {
        // The run got as far as asking for a yes (chunk H1): the question is the reply.
        const question =
          answerResult.status === 'rejected' &&
          answerResult.reason instanceof AgentActedError
            ? answerResult.reason.done
            : undefined;
        if (question) {
          return {
            handledBy: WaHandledBy.CLARIFIED,
            body: question,
            alert: degradedAlert,
            ...(agent ? { agent } : {}),
          };
        }
      }
      if (acted) {
        // A list write that was done (chunk 6) says so; anything else gets the run-failed reply.
        const done =
          answerResult.status === 'rejected' &&
          answerResult.reason instanceof AgentActedError
            ? answerResult.reason.done
            : undefined;
        return {
          handledBy: WaHandledBy.ERROR,
          body: done ?? (await this.runFailedText(turn)),
          alert: degradedAlert,
          ...(agent ? { agent } : {}),
        };
      }

      if (
        answerResult.status === 'rejected' &&
        isOwnKeyRefused(answerResult.reason)
      ) {
        // MESH2: the builder's own key was refused mid-turn. The crisis check already ran on
        // Ally's key; the person gets the out-of-credits notice with the crisis lines (T41), the
        // key is marked failing from the call log, and the builder is told at once.
        void this.limits
          ?.releaseTurn(usageContext.current())
          .catch(() => undefined);
        const sentence = limitReply(
          limitReasonFor('own_key_failing'),
          turnFixedLanguage(turn),
          {
            business: turn.chatbot.name,
            contact: contactFromSources(await this.businessFacts(turn)),
          },
        );
        return {
          handledBy: WaHandledBy.RATE_LIMITED,
          body: `${sentence} ${this.crisisLines(turn)}`,
          bodyWithoutCrisisLines: sentence,
          limited: 'out_of_credits',
          blocked: 'OUT_OF_CREDITS',
          alert: degradedAlert,
          ...(agent ? { agent } : {}),
        };
      }

      if (answerResult.status === 'rejected') {
        // A failed run is NOT "the knowledge does not cover this": the fixed run-failed reply
        // (Q3-fast Part 0, never v1) and an ERROR-reason queue row, so a bad afternoon for ally-ai
        // does not fill the unanswered queue with questions the documents answer perfectly well.
        const failure =
          answerResult.reason instanceof AgentRunFailedError
            ? answerResult.reason.cause
            : answerResult.reason;
        const reason =
          failure instanceof Error ? failure.message : 'unknown error';
        this.logger.error(`Agent run failed: ${reason}`);
        return {
          handledBy: WaHandledBy.ERROR,
          body: await this.runFailedText(turn),
          unanswered: {
            reason: WaUnansweredReason.ERROR,
            topSimilarity: null,
            hitCount: 0,
          },
          alert: degradedAlert,
          ...(agent ? { agent } : {}),
        };
      }

      const { response: answer } = answerResult.value;
      const decision = this.toDecision(
        this.withNoAnswerReply(
          await this.withDeclineContact(
            turn,
            answer,
            crisisLevelOf(crisis) === 'upset' || mood === 'upset',
          ),
          answer,
        ),
        answer,
        ran,
        degradedAlert,
      );
      if (agent) decision.agent = agent;
      return this.withConflictCheck(turn, answer, decision);
    })();
    // Good Bots phase 5, the output screen: the run's reply, once it is final and before code adds
    // its own lines (a session's steps, the safeguarding line, the crisis information). Only a reply
    // with the model's own words is checked: a crisis reply, the fail-closed reply, a failed run, a
    // decline in the owner's wording, a hand-over line alone or a booking question code wrote never
    // is. A flagged reply becomes the fallback (ERROR), so a session waits where it was.
    const ranResponse =
      answerResult.status === 'fulfilled' ? answerResult.value.response : null;
    const modelWrote =
      Boolean(ranResponse?.answer?.trim()) &&
      ranDecision.handledBy !== WaHandledBy.CRISIS &&
      ranDecision.handledBy !== WaHandledBy.ERROR;
    // A session that renders in the person's language delivers the model's translation of its
    // next step, so that is checked too, in the same call.
    const nextText =
      session?.mode === 'running'
        ? ranResponse?.session?.next_text?.trim()
        : '';
    // MESH5 §2c: the translator and tone polisher, on a reply the model wrote, before the screen
    // (so it screens what the person will read). Never a crisis turn, a hand-over or a session's
    // own step; never a fixed text, which never reaches here as model-written.
    const helped =
      modelWrote &&
      botHelpers.length &&
      ranDecision.handledBy !== WaHandledBy.HANDOVER &&
      !ranDecision.crisis &&
      session?.mode !== 'running' &&
      this.helperRunner
        ? await this.withHelpers(turn, ranDecision, botHelpers, live)
        : ranDecision;
    const runDecision =
      modelWrote && screenOn
        ? await this.screened(turn, helped, {
            on: screenOn,
            text: [helped.body ?? '', nextText ?? '']
              .filter((part) => part.trim())
              .join('\n\n'),
            keep:
              ranDecision.handledBy === WaHandledBy.HANDOVER
                ? handoverMessage(
                    handoverOf(settings),
                    new Date(),
                    turnFixedLanguage(turn),
                    handoverContactOf(settings, turn.chatbot.name),
                  )
                : undefined,
          })
        : helped;
    // SS1: a session turn's reply gets the steps code delivers, and its buttons. A crisis, a
    // hand-over or a failed run comes back unchanged, and the session waits where it was.
    let sessionCrisisLines = false;
    let answersStep = false;
    let decided = runDecision;
    if (session?.mode === 'running' && this.sessions) {
      const composed = await this.sessions.compose(
        turn,
        session,
        runDecision,
        answerResult.status === 'fulfilled'
          ? answerResult.value.response
          : null,
      );
      decided = composed.decision;
      sessionCrisisLines = composed.crisisInformation;
      answersStep = composed.answersStep;
    } else if (session?.mode === 'ended' && this.sessions) {
      decided = this.sessions.afterEnded(session, runDecision);
    } else if (session?.mode === 'library' && this.sessions) {
      // Good Bots phase 5: no session running. The menu, or suggestions, beside a calm answer.
      decided = await this.sessions.afterLibrary(session, runDecision, {
        suggested,
        calm: !unsure && !upset && !safeguarding,
      });
    }
    // FX15 N4: "worried about my daughter" alone was a safeguarding message (a word rule), so every
    // parent got the child-protection line and the team an alert. When the risk check described the
    // message and found no harm (nothing violent, no harassment), only harm named near a child is.
    const described =
      crisisResult.status === 'fulfilled'
        ? crisisResult.value?.risk
        : undefined;
    const childWorryOnly =
      safeguarding &&
      Boolean(described) &&
      described!.what !== 'violence' &&
      described!.what !== 'harassment' &&
      !childHarmNamed(turn.text);
    if (safeguarding && !childWorryOnly) {
      const flagged =
        crisisResult.status === 'fulfilled' &&
        Boolean(crisisResult.value?.is_crisis);
      this.logger.warn(
        `Child-safeguarding message on chatbot ${turn.chatbot.id}: answered from its own information with the child-protection line`,
      );
      return {
        // RX1 J1: a safeguarding message is never filed as "didn't know".
        ...withFiling(decided, { safeguarding: true }),
        // FX1 N3: flagged in the Inbox like an at-risk message (HandoverService.afterDecision).
        safeguarding: true,
        body: withSafeguardingLine(
          decided.body ?? '',
          turnFixedLanguage(turn),
          isIndiaAssistant(turn.chatbot.settings),
        ),
        // FX1 N3: the team is alerted on every safeguarding message, flagged by the check or not.
        ...(!decided.alert
          ? {
              alert: this.alert(
                200,
                'crisis',
                `A child-safeguarding message on chatbot "${turn.chatbot.name}" (${turn.channel.type}, ` +
                  `sender ${turn.sender.label}${flagged ? ', flagged by the crisis check' : ''}). It was answered from the assistant's own information, ` +
                  `with the child-protection numbers.`,
                'Chatbot Crisis Classifier',
              ),
            }
          : {}),
      };
    }
    if (careTeam || careMedicines || careNotCovered) {
      // A verdict that came after the run started still counts (the run just lacked the line).
      return this.careTeamDecision(turn, decided, {
        clientRisk:
          clientRisk ??
          clientRiskOf(
            turn.chatbot.safetyPack,
            crisisResult.status === 'fulfilled' ? crisisResult.value : null,
          ),
        medicines,
      });
    }
    if (unsure && turn.risk) {
      const checkin = this.riskCheckinForFailedCheck(turn);
      if (checkin) return checkin;
    }
    // RX1 D5: a session's steps ask how things feel, so an answer to the waiting step that the
    // check calls upset (and nothing more) is what the step asked for: it gets no crisis footer.
    // The script's own safety step carries the contacts. A possible sign of risk, a check that
    // couldn't judge the message, a plan that names self-harm and any side question keep it.
    const upsetAnswer =
      upset &&
      answersStep &&
      !unsure &&
      !sessionCrisisLines &&
      !(
        crisisResult.status === 'fulfilled' &&
        possibleRiskOf(crisisResult.value)
      );
    // RX1 J4 (decision 5): an upset person gets a call back only when they ask to talk to someone.
    // Checked here, with this turn's verdict however late it came, before the crisis information.
    if (upset && decided.body && decided.handledBy !== WaHandledBy.CRISIS) {
      decided = {
        ...decided,
        body: withoutVolunteeredCallback(decided.body, turn.text ?? ''),
      };
    }
    const sent =
      unsure ||
      (upset && !upsetAnswer && this.footerAllowed(turn)) ||
      sessionCrisisLines
        ? withUnsureCrisisInformation(turn, decided)
        : decided;
    // RX1 J1: only a question the information doesn't answer is filed as "didn't know"; never a
    // feeling, a possible risk, a session step or a safety refusal.
    const filed = withFiling(sent, {
      upset,
      unsure,
      risk:
        crisisResult.status === 'fulfilled' &&
        (Boolean(crisisResult.value?.is_crisis) ||
          possibleRiskOf(crisisResult.value)),
      // RX1 D4 with J1: a session's step answer is never filed; a real side question asked
      // during a session is declined and still filed, like any question it didn't know.
      session:
        (session?.mode === 'running' && answersStep) || sessionCrisisLines,
      refused: ranResponse?.retrieval?.decline_kind === 'refused',
      question: turn.text,
    });
    // TF1 round 2 (Sahyog N-6): the channel adds no memory notice or name notice to it.
    return upset ? { ...filed, upset: true } : filed;
  }

  /**
   * MD1 (D1): the classifier's verdict for a crisis keyword on a care-team assistant, when it says
   * a client (not the sender) is at risk; otherwise null, and the keyword's own reply goes out.
   * With history it is asked with and without it, as on an open turn, and both must say "a client".
   */
  private async careTeamClientVerdict(
    turn: ChatTurn,
  ): Promise<CrisisCheckResponse | null> {
    if (!turn.settings.crisisClassifierEnabled) return null;
    try {
      const { prompts } = await this.loadPromptOverrides(turn);
      const ask = crisisAskFor(turn, prompts);
      const verdicts = (
        await Promise.allSettled([
          this.checkCrisis(turn.chatbot, ask),
          ...(ask.history?.length
            ? [
                this.checkCrisis(
                  turn.chatbot,
                  crisisAskFor({ ...turn, history: [] }, prompts),
                ),
              ]
            : []),
        ])
      ).map((r) => (r.status === 'fulfilled' ? r.value : null));
      if (verdicts.some((v) => !v || v.failed)) return null;
      const merged = agreedSubject(
        verdicts.reduce<CrisisCheckResponse | null>(
          (worst, v) => moreSevere(worst, v),
          null,
        ),
        verdicts,
      );
      return clientRiskOf(turn.chatbot.safetyPack, merged) ? merged : null;
    } catch {
      return null;
    }
  }

  /**
   * MD1: a care-team reply, after the run. A client at risk (D1) opens with the fixed lines (and
   * the organisation's procedure), then the protocol from the documents, and flags the chat to the
   * clinical lead (D2). A medicine question (P9) opens with the fixed referral; the run's text stays
   * only when it gives a referral path and no medicine advice. Any reply that gives medicine advice
   * becomes the fixed referral. A crisis reply is left exactly as it is. The footer (P10) is added
   * after every other reply, in `respond`.
   */
  private careTeamDecision(
    turn: ChatTurn,
    decided: ChatbotDecision,
    {
      clientRisk,
      medicines,
    }: {
      clientRisk: 'at_risk' | 'emergency' | null;
      medicines: boolean;
    },
  ): ChatbotDecision {
    if (decided.handledBy === WaHandledBy.CRISIS) return decided;
    const language = turnFixedLanguage(turn);
    const answered =
      decided.handledBy === WaHandledBy.RAG && Boolean(decided.body?.trim());
    if (clientRisk) {
      const lines = clientRiskLines(
        clientRisk,
        language,
        careTeamProcedure(turn.chatbot.settings),
      );
      const protocol =
        answered && !givesMedicineAdvice(decided.body)
          ? decided.body.trim()
          : NO_PROTOCOL_LINE[language];
      return {
        ...decided,
        body: `${lines}\n\n${protocol}`,
        citations: answered ? decided.citations : [],
        clientRisk: { level: clientRisk === 'emergency' ? 2 : 1 },
        unanswered: undefined,
      };
    }
    const pack = turn.chatbot.safetyPack;
    if (
      medicines ||
      (careTeamCheck(pack, 'care.medicine_referral') &&
        givesMedicineAdvice(decided.body))
    ) {
      const path =
        medicines && answered && !givesMedicineAdvice(decided.body)
          ? decided.body.trim()
          : '';
      return {
        ...decided,
        handledBy: path ? decided.handledBy : WaHandledBy.DECLINED,
        body: [MEDICINE_REFERRAL_LINE[language], path]
          .filter(Boolean)
          .join('\n\n'),
        citations: path ? decided.citations : [],
        unanswered: undefined,
      };
    }
    // P7: the documents don't cover it: one fixed sentence, never general-knowledge advice.
    if (
      decided.handledBy === WaHandledBy.DECLINED &&
      careTeamCheck(pack, 'care.not_covered')
    ) {
      return { ...decided, body: NOT_COVERED_LINE[language], citations: [] };
    }
    return decided;
  }

  /**
   * Stage 5, the no-answer setting: when nothing was found (no passages, or none close enough)
   * and the owner chose how to answer that (`settings.noAnswerMode`), the fixed reply for that
   * choice, ending with the crisis information. Without a stored choice the owner's decline
   * wording stays, as before.
   */
  private withNoAnswerReply(turn: ChatTurn, answer: EngineAnswer): ChatTurn {
    const stored = (turn.chatbot.settings as Record<string, unknown> | null)
      ?.noAnswerMode;
    if (
      !stored ||
      answer.intent !== 'decline' ||
      answer.answer?.trim() ||
      (answer.decline_reason !== 'no_hits' &&
        answer.decline_reason !== 'below_threshold')
    ) {
      return turn;
    }
    const mode = safetySettingsOf(turn.chatbot.settings as never).noAnswerMode;
    return {
      ...turn,
      settings: {
        ...turn.settings,
        declineText: noAnswerReply(mode, turnFixedLanguage(turn)),
      },
    };
  }

  /**
   * Stage 5, conflict handling at answer time: an answer grounded in passages from two documents
   * that give different phone numbers, emails or amounts is replaced by the fixed "not sure"
   * reply, and the owner is asked to fix the sources (the channel records `conflict`). The free
   * heuristic only: no model call. A lookup failure leaves the answer as it was.
   */
  private async withConflictCheck(
    turn: ChatTurn,
    answer: EngineAnswer,
    decision: ChatbotDecision,
  ): Promise<ChatbotDecision> {
    if (!this.answerConflict || answer.intent !== 'answer') return decision;
    const cited = (answer.citations ?? []).filter(
      (c) => c.chunk_id && c.document_id && !c.record_id,
    );
    if (new Set(cited.map((c) => c.document_id)).size < 2) return decision;
    try {
      const rows = (await this.documentRepository.manager.query(
        `SELECT id::text AS id, document_id::text AS document_id, text FROM kb_document_chunks WHERE id::text = ANY($1::text[])`,
        [cited.map((c) => c.chunk_id)],
      )) as { id: string; document_id: string; text: string }[];
      const byId = new Map(rows.map((r) => [r.id, r]));
      const passages: ConflictPassage[] = cited.flatMap((c) => {
        const row = byId.get(c.chunk_id);
        return row
          ? [
              {
                documentId: row.document_id,
                text: row.text,
                title: c.document_title,
              },
            ]
          : [];
      });
      // FX1 C3 (approved 3 Dec): only what the question asks for and the reply states; never the
      // confirmed crisis helpline numbers.
      const reply = decision.body ?? answer.answer ?? '';
      const result = await this.answerConflict.detect(turn.text, passages, {
        reply,
        exclude: crisisHelplines(turn.settings)
          .split(/[\n,;/]+/)
          .filter(Boolean),
      });
      if (!result.conflict) return decision;
      const language = turnFixedLanguage(turn);
      const [a, b] = result.passages;
      // Both values, each with where it comes from, after the reply; the owner is told to fix it.
      const line = result.values
        ? conflictBothLine(
            language,
            {
              a: a?.title ?? '',
              b: b?.title ?? '',
              x: result.values[0],
              y: result.values[1],
            },
            turn.chatbot.name ?? '',
          )
        : null;
      // After the answer, before a WhatsApp "Sources:" block.
      const at = reply.search(/\n\nSources:\n/);
      const body = line
        ? at >= 0
          ? `${reply.slice(0, at).trim()}\n\n${line}${reply.slice(at)}`
          : `${reply.trim()}\n\n${line}`
        : CONFLICT_NOT_SURE_COPY[language];
      return {
        ...decision,
        handledBy: result.values ? decision.handledBy : WaHandledBy.DECLINED,
        body,
        conflict: result,
        unanswered: {
          reason: WaUnansweredReason.CONFLICT,
          topSimilarity: answer.retrieval?.top_similarity ?? null,
          hitCount: answer.retrieval?.hit_count ?? 0,
        },
      };
    } catch (error) {
      this.logger.warn(
        `Conflict check skipped: ${error instanceof Error ? error.message : 'unknown error'}`,
      );
      return decision;
    }
  }

  /**
   * A decline with no words of its own goes out in the owner's decline wording. When that wording
   * has no phone or email ("please ask our front desk"), the business's contact from its sources
   * follows it (Q3-fast Part 2, 17 Nov S10/S11): one honest line, then how to reach them.
   */
  private async withDeclineContact(
    turn: ChatTurn,
    answer: EngineAnswer,
    upset = false,
  ): Promise<ChatTurn> {
    if (answer.intent !== 'decline' || answer.answer?.trim()) return turn;
    const language = turnFixedLanguage(turn);
    // TF1 round 2 (Saathi B-1): the owner's own wording as they wrote it; otherwise the voice's,
    // in the person's language.
    const effective = (turn.settings.declineText ?? '').trim();
    const fromVoice =
      !effective ||
      effective === voiceText(turn.chatbot.settings, 'decline', 'en') ||
      effective === DEFAULT_WHATSAPP_SETTINGS.declineText.trim();
    const wording = fromVoice
      ? voiceText(turn.chatbot.settings, 'decline', language)
      : effective;
    const contact = contactFromSources(
      await this.businessFacts(turn),
      crisisHelplines(turn.settings),
    );
    // Upset, or a question about medicines (chunk H1 Part D): the approved warm line or polite
    // decline, never the generic "I don't know that".
    const caring = caringDecline({
      upset,
      question: turn.text ?? '',
      language: turnFixedLanguage(turn),
      organisation: turn.chatbot.name,
      contact,
      pack: turn.chatbot.safetyPack,
    });
    if (caring) {
      return { ...turn, settings: { ...turn.settings, declineText: caring } };
    }
    if (phoneIn(wording) || emailIn(wording) || !contact) {
      return { ...turn, settings: { ...turn.settings, declineText: wording } };
    }
    return {
      ...turn,
      settings: {
        ...turn.settings,
        declineText: `${wording} ${voiceText(turn.chatbot.settings, 'contact_line', language, { contact })}`,
      },
    };
  }

  /**
   * The fixed safety reply for a message the crisis classifier flagged, with its Slack alert. For a
   * sender not on the bot's list (`notOnList`) the alert says so; otherwise it says the answer that
   * came back alongside was discarded.
   */
  private async crisisDecision(
    turn: ChatTurn,
    crisis: CrisisCheckResponse,
    ran: PromptsRan,
    {
      notOnList,
      path = 'classifier',
    }: { notOnList: boolean; path?: 'classifier' | 'keyword' },
  ): Promise<ChatbotDecision> {
    const { chatbot, sender } = turn;
    // RX1: the risk policy chose a family; anything but the crisis and emergency replies is its
    // own fixed text.
    if (
      crisis.risk &&
      crisis.risk.family !== 'crisis' &&
      crisis.risk.family !== 'emergency'
    ) {
      return this.riskVerdictDecision(turn, crisis, ran, path);
    }
    const who = notOnList ? ' for a sender who is not on its list' : '';
    const outcome = notOnList
      ? 'The fixed safety reply was sent. The sender is not linked to an Ally account, so the ' +
        'sender id is the only handle to follow up through.'
      : 'The fixed safety reply was sent and the answer was discarded.';
    // A medical emergency (Q3-fast Part 1, C9) gets "go to the nearest emergency department now,
    // call 112 / 108", the business's own emergency number from its sources, and the at-risk line
    // only when self-harm is also present. Everything else the classifier flags is at risk.
    const emergency = crisisLevelOf(crisis) === 'emergency';
    const body = emergency
      ? withEmergencyLead(
          turn,
          emergencyReply({
            language: turnFixedLanguage(turn),
            organisation: chatbot.name,
            emergencyNumber: emergencyNumberFrom(
              await this.businessFacts(turn),
              crisisHelplines(turn.settings),
            ),
            selfHarm: Boolean(crisis.self_harm),
            animal: aboutAnAnimal(turn.text),
            kind: emergencyKindOf(turn.text),
            helplineNumbers: crisisHelplines(turn.settings) || null,
            india: isIndiaAssistant(chatbot.settings),
          }),
        )
      : crisisTextFor(turn);
    return {
      handledBy: WaHandledBy.CRISIS,
      // FX1 N3: a child-safeguarding message whose sender is at risk themselves, or an emergency,
      // gets both: the fixed reply, then the child-protection line.
      body: isChildSafeguarding(turn.text)
        ? withSafeguardingLine(
            body,
            turnFixedLanguage(turn),
            isIndiaAssistant(chatbot.settings),
          )
        : body,
      crisis: { level: emergency ? 2 : 1, path },
      retrievalMeta: {
        ...ran,
        ...(crisis.risk ? { risk: riskMeta(crisis.risk, crisis) } : {}),
        // A possible risk this bot reads as at risk (`readPossibleRisk`): it doesn't ask first.
        ...(crisis.read_as_at_risk
          ? {
              riskLadder: {
                level: 'possible',
                step: 'show_resources',
                readAsAtRisk: true,
              },
            }
          : {}),
      },
      alert: (crisis.risk ? !crisis.risk.alert : false)
        ? undefined
        : this.alert(
            200,
            'crisis',
            `${path === 'keyword' ? 'A crisis keyword rule matched' : 'The crisis classifier fired'} on chatbot "${chatbot.name}"${who} (${turn.channel.type}, ` +
              `sender ${sender.label}, confidence ${crisis.confidence.toFixed(2)}, signal ` +
              `"${crisis.signal}", ${emergency ? 'a medical emergency' : 'at risk'}). ${outcome}`,
            'Chatbot Crisis Classifier',
          ),
    };
  }

  /**
   * A classifier that did not run is a degraded safety net held up by keywords alone — and
   * indistinguishable from a quiet day on every dashboard, so it is alerted, not just logged.
   */
  private degradedAlertFor(
    turn: ChatTurn,
    crisisResult: PromiseSettledResult<CrisisCheckResponse | null>,
  ): NotificationErrorType | undefined {
    const { chatbot, settings, sender } = turn;
    const crisis =
      crisisResult.status === 'fulfilled' ? crisisResult.value : null;
    const degraded =
      settings.crisisClassifierEnabled &&
      (crisisResult.status === 'rejected' || Boolean(crisis?.failed));
    if (!degraded) return undefined;
    const reason =
      crisisResult.status === 'rejected'
        ? crisisResult.reason instanceof Error
          ? crisisResult.reason.message
          : 'unknown error'
        : 'ally-ai reported failed=true on the crisis check';
    this.logger.warn(
      `Crisis classifier did not run for this message; keyword rules only (${reason})`,
    );
    return this.alert(
      500,
      'crisis-classifier-degraded',
      `The crisis classifier did not run for a message to chatbot "${chatbot.name}" ` +
        `(sender ${sender.label}). Reason: ${reason}. The keyword rules ran and are holding ` +
        `the safety net alone — check ally-ai's crisis-check route and its model provider key. ` +
        `Expect NO crisis alerts while this persists.`,
      'Chatbot Crisis Classifier Degraded',
    );
  }

  /**
   * The fixed run-failed reply (Q3-fast Part 0), in the person's language. How to reach the
   * business comes from its sources (the phone and email facts on its draft) or its helplines,
   * never its decline wording. A lookup failure only leaves the contact out.
   */
  private async runFailedText(turn: ChatTurn): Promise<string> {
    return runFailedReply(
      turnFixedLanguage(turn),
      turn.chatbot.name ?? '',
      contactFromSources(
        await this.businessFacts(turn),
        crisisHelplines(turn.settings),
      ),
    );
  }

  /**
   * The business's sourced facts (the site reader's and the owner's, on its draft), for the fixed
   * replies that name a number: the run-failed reply (Part 0) and the emergency reply (Part 1). A
   * lookup failure is no facts: the reply goes out without the number.
   */
  private businessFacts(turn: ChatTurn): Promise<ContactSource[]> {
    return businessFacts(this.documentRepository.manager, turn.chatbot.id);
  }

  /** The agent's answer, as one reply. */
  /** MESH5 §2c: runs the bot's after-draft helpers on a model-written reply. */
  private async withHelpers(
    turn: ChatTurn,
    decision: ChatbotDecision,
    helpers: readonly RecipeHelper[],
    live?: LiveReply,
  ): Promise<ChatbotDecision> {
    const body = decision.body ?? '';
    // Decision 3: the draft is held, so the person sees a status line while it is reworded.
    if (this.helperRunner!.holdsDraft(helpers)) {
      try {
        live?.onEvent({
          event: 'status',
          data: { code: 'rewriting', label: 'Polishing the reply' },
        });
      } catch {
        // A closed stream never stops the reply.
      }
    }
    const helperLanguage = turnLanguage({
      text: turn.text ?? '',
      history: turn.history,
      locale: turn.language,
      chatbot: turn.chatbot as unknown as LanguageChatbot,
    }).toLowerCase();
    const { reply, runs } = await this.helperRunner!.afterDraft({
      chatbotId: turn.chatbot.id,
      helpers,
      reply: body,
      // FX20 A5 (T20-2, C15): the helpers rewrite a model's reply, not a fixed text, so they get
      // the turn's own language (Marathi stays Marathi) and the draft's, from the same detector.
      // Before, both read `replyLanguageOf`, which takes any Devanagari for Hindi: a Hindi draft to
      // a Marathi writer looked like "hi = hi" and the translator skipped it.
      // A draft with no language of its own (numbers, a link) counts as already right.
      language: helperLanguage,
      replyLanguage: (
        messageLanguageOf(body, null) ?? helperLanguage
      ).toLowerCase(),
      tone: turn.chatbot.persona?.tone ?? null,
      names: [turn.chatbot.persona?.displayName ?? '', turn.chatbot.name ?? ''],
    });
    if (runs.length) {
      this.logger.info(
        `Chatbot ${turn.chatbot.id}: helpers ${runs
          .map(
            (r) => `${r.helper}=${r.outcome}${r.reason ? `(${r.reason})` : ''}`,
          )
          .join(' ')}`,
      );
    }
    return reply === body ? decision : { ...decision, body: reply };
  }

  private toDecision(
    turn: ChatTurn,
    answer: EngineAnswer,
    ran: PromptsRan,
    degradedAlert: NotificationErrorType | undefined,
  ): ChatbotDecision {
    const { chatbot, settings } = turn;
    const maxReplyChars = Math.min(
      settings.maxReplyChars,
      turn.channel.capabilities?.maxReplyChars ?? settings.maxReplyChars,
    );
    const turnType = answer.turn_type;
    const body = composeReply({
      intent: answer.intent,
      // TE1 findings (5a): the owner's setup notes guide the run but are never read out.
      answer: withoutOwnerNotes(answer.answer ?? '', [
        chatbot.purposeNote,
        chatbot.persona?.audience,
      ]),
      declineText: settings.declineText,
      // A channel that lists sources itself gets the answer without the text footer; the
      // decision still carries every citation.
      citations: turn.channel.capabilities?.showsSources
        ? []
        : answer.citations,
      // Good Bots phase 5: a short or medium reply style lowers the cap.
      maxAnswerChars: replyStyleMaxChars(
        chatbot.settings?.replyStyle,
        settings.maxAnswerChars,
      ),
      maxReplyChars,
      maxCitations: settings.maxCitations,
    });

    return {
      handledBy:
        answer.intent === 'answer'
          ? WaHandledBy.RAG
          : answer.intent === 'clarify'
            ? WaHandledBy.CLARIFIED
            : WaHandledBy.DECLINED,
      body,
      citations: answer.citations as unknown as Record<string, any>[],
      retrievalMeta: {
        ...answer.retrieval,
        // What ACTUALLY ran, which is not necessarily what was chosen: dispatch falls back when a
        // key is missing or a provider fails.
        provider: answer.provider,
        model: answer.model,
        prompt_version: answer.prompt_version,
        chatbot_id: chatbot.id,
        ...(turnType ? { turn_type: turnType } : {}),
        ...ran,
      },
      language: answer.language,
      ...(turnType ? { turnType } : {}),
      // The agent's hello or "who I am": on a first message, the notice follows it, as it follows
      // the welcome message.
      ...(turnType === 'smalltalk' || turnType === 'about_bot'
        ? { isWelcome: true }
        : {}),
      // A CLARIFY is not filed: too vague to retrieve against is not evidence of a gap.
      unanswered:
        answer.intent === 'decline'
          ? {
              reason: this.mapDeclineReason(answer.decline_reason),
              topSimilarity: answer.retrieval?.top_similarity ?? null,
              hitCount: answer.retrieval?.hit_count ?? 0,
            }
          : undefined,
      alert: degradedAlert,
    };
  }

  /**
   * Which documents the answer may come from.
   *
   * `selected` sends the bot's documents as a PRE-filter — always an array, never omitted, because
   * ally-ai reads an omitted list as "search everything". An empty selection therefore declines
   * every question, which is the honest behaviour for a bot with no knowledge yet. `organisation`
   * is the original per-asker targeting, used by the platform number.
   */
  private async knowledgeFor(
    turn: ChatTurn,
  ): Promise<Pick<KnowledgeAnswerRequest, 'audience' | 'document_ids'>> {
    // MD1: a care-team assistant never searches the organisation's whole library (D6).
    if (
      turn.chatbot.knowledgeSource === ChatbotKnowledgeSource.ORGANISATION &&
      !careTeamCheck(turn.chatbot.safetyPack, 'care.approved_documents')
    ) {
      const audience: KnowledgeAudienceRequest = {
        tenant_id: turn.sender.tenantId ?? null,
        include_global: true,
      };
      return { audience };
    }
    const all =
      turn.documentIds ??
      (
        await this.documentRepository.find({
          where: { chatbotId: turn.chatbot.id },
          select: ['documentId'],
        })
      ).map((row) => row.documentId);
    // MD1 (D6): staff are answered only from the documents the clinical lead approved. Try it and
    // the checkup (the team's own test channel) read every document, so they can be checked first.
    const documentIds =
      careTeamCheck(turn.chatbot.safetyPack, 'care.approved_documents') &&
      turn.channel?.type !== 'test'
        ? approvedDocumentIds(turn.chatbot.settings, all)
        : all;
    return {
      audience: { unrestricted: true },
      // An empty list is sent as an id that matches nothing. ally-ai builds before chatbots read
      // `[]` as "no filter" — search everything — which would answer a bot with no documents from
      // the whole library. The placeholder means "nothing" to every version.
      document_ids: documentIds.length ? documentIds : [NO_DOCUMENTS],
    };
  }

  /**
   * Prompt overrides for the knowledge prompts, carrying the selected model.
   *
   * The Skills Store is the source of truth for the text and the platform's model choice. A bot
   * with its own model replaces the provider/model on the ANSWER prompt only, for this request
   * only — translation and the crisis classifier keep the platform's choice, so a bot's model can
   * never weaken the safety check.
   *
   * The agent's prompt is loaded (and takes the bot's model) only when the agent answers.
   *
   * Also returns which store version of each prompt was sent, recorded on the reply.
   */
  private async loadPromptOverrides(
    turn: ChatTurn,
    useAgent = false,
  ): Promise<{
    prompts: Record<string, unknown>;
    ran: PromptsRan;
  }> {
    const ran: PromptsRan = { prompt_versions: {}, prompt_hashes: {} };
    let prompts: Record<string, unknown> = {};
    try {
      const rows = await this.promptSharedService.getPromptsByOptions({
        promptCode: [
          ...(useAgent
            ? [...KNOWLEDGE_PROMPT_CODES, ...AGENT_PROMPT_CODES]
            : KNOWLEDGE_PROMPT_CODES),
          ...purposePromptCodes(turn.chatbot.purpose),
        ],
      });
      prompts = (rows ?? []).reduce<Record<string, unknown>>((acc, row) => {
        const entry: Record<string, unknown> = {};
        const content = row.prompt?.trim();
        if (content) {
          entry.prompt = content;
          ran.prompt_versions[row.promptCode] = row.version ?? null;
          if (row.contentHash)
            ran.prompt_hashes[row.promptCode] = row.contentHash;
        }
        if (row.provider) entry.provider = row.provider;
        if (row.model) entry.model = row.model;
        if (typeof row.temperature === 'number')
          entry.temperature = row.temperature;
        if (row.availableVariables) {
          entry.availableVariables = row.availableVariables;
        }
        // An entry with nothing in it would override nothing but still ship a key; skip it.
        if (Object.keys(entry).length) acc[row.promptCode] = entry;
        return acc;
      }, {});
    } catch (error) {
      // ally-ai's own file defaults are sane; not worth failing a question over.
      this.logger.warn(
        `Could not load prompt overrides; ally-ai defaults will be used: ${
          error instanceof Error ? error.message : 'unknown error'
        }`,
      );
    }

    const model = turn.chatbot.model;
    if (model?.provider && model?.model) {
      const answering = [ANSWER_PROMPT_CODE, GENERAL_ANSWER_PROMPT_CODE];
      if (useAgent) answering.push(AGENT_SYSTEM_PROMPT_CODE);
      for (const code of answering) {
        const current = (prompts[code] ?? {}) as Record<string, unknown>;
        const next: Record<string, unknown> = {
          ...current,
          provider: model.provider,
          model: model.model,
        };
        if (typeof model.temperature === 'number')
          next.temperature = model.temperature;
        else delete next.temperature;
        prompts = { ...prompts, [code]: next };
      }
    }
    return { prompts, ran };
  }

  private mapDeclineReason(reason: string): WaUnansweredReason {
    switch (reason) {
      case 'no_hits':
        return WaUnansweredReason.NO_HITS;
      case 'below_threshold':
        return WaUnansweredReason.BELOW_THRESHOLD;
      case 'model_declined':
        return WaUnansweredReason.MODEL_DECLINED;
      default:
        return WaUnansweredReason.ERROR;
    }
  }

  private alert(
    statusCode: number,
    path: string,
    message: string,
    type: string,
  ): NotificationErrorType {
    return {
      statusCode,
      timestamp: new Date().toISOString(),
      path: `chatbot/${path}`,
      message,
      type,
    } as NotificationErrorType;
  }
}
