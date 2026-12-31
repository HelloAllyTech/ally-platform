import { RouteTicketService } from 'src/llm/router/route-ticket.service';
import type {
  RoleplayLabCatalog,
  RoleplayLabHandover,
  RoleplayLabPracticeCalls,
  RoleplayLabIngredientCatalog,
} from 'src/roleplay-lab/type/roleplay-lab.types';
import { usageHeaders } from 'src/billing/context/usage-context';
import {
  HttpStatus,
  Injectable,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import { DataSource } from 'typeorm';
import { EventEmitter2 } from '@nestjs/event-emitter';
import axios, { AxiosError } from 'axios';
import {
  ContextChunkBulkUpsertResponse,
  ContextChunkIdsResponse,
  ContextChunkSearchRequest,
  ContextChunkSearchResponse,
  ContextChunkUpsertItem,
  ContextEmbedResponse,
} from '../dto/context-chunk.dto';
import {
  aiFailureToHttpException,
  AiUpstreamError,
  classifyAiFailure,
  isRetryableAiFailure,
} from '../exception/ai-upstream.exception';
import { ErrorCode } from '../../exception/error-code.enum';
import { FAILURE_MESSAGES } from '../../exception/failure-messages';
import { v4 as uuidv4 } from 'uuid';
import { NudgeRequest, NudgeResponse } from '../../chat/type/chat.type';
import {
  RetryOnFail,
  RetryWithinBudget,
} from '../../common/decorator/retry.decorator';
import { AppConfigService } from '../../config/config.service';
import { LoggerService } from '../../logger/logger.service';
import { NotificationErrorType } from '../../notification/type/notification.error.type';
import { CrisisClassifierHealth } from '../util/crisis-classifier-health';
import {
  answered,
  firstAnsweredOf,
  settleCrisisCheck,
  unwrapCrisisCheck,
} from '../util/crisis-check-race';
import { ENDPOINTS } from '../constants/endpoints.constants';
import type {
  BuilderChangeRequest,
  BuilderChangeResponse,
  BuilderExtractRequest,
  BuilderRowsRequest,
  BuilderRowsResponse,
  BuilderSetupAnswersRequest,
  BuilderSetupAnswersResponse,
  BuilderExtractResponse,
  BuilderStepRequest,
  BuilderStepResponse,
  BuilderStreamEvent,
} from '../dto/builder.dto';
import {
  BUILDER_LIMITS,
  AGENT_RUN_LIMITS,
  CRISIS_CHECK_LIMITS,
  KNOWLEDGE_ANSWER_LIMITS,
} from '../constants/knowledge-answer.constants';
import { SseParser } from '../util/sse-parser';
import {
  CHECKUP_GRADE_TIMEOUT_MS,
  type CheckupGradeRequest,
  type CheckupGradeResponse,
  type CheckupQuestionsRequest,
  type CheckupQuestionsResponse,
} from '../dto/checkup.dto';
import {
  HelplineRiskRequest,
  HelplineRiskResponse,
  HelplineTurnRequest,
  HelplineTurnResponse,
} from '../dto/helpline-copilot.dto';
import {
  AgentRunRequest,
  AgentRunResponse,
  ConversationSummaryRequest,
  ConversationSummaryResponse,
  MemoryCheckRequest,
  MemoryCheckResponse,
  AgentStreamEvent,
  CrisisCheckRequest,
  CrisisCheckResponse,
  KnowledgeAnswerRequest,
  KnowledgeAnswerResponse,
  KnowledgeChunkAudienceRequest,
  KnowledgeChunkAudienceResponse,
  KnowledgeChunkBulkUpsertRequest,
  KnowledgeChunkBulkUpsertResponse,
  KnowledgeChunkDeleteResponse,
  KnowledgeChunkSearchHit,
  KnowledgeChunkSearchRequest,
  KnowledgeCorpus,
} from '../dto/knowledge.dto';
import {
  AddReferenceDocumentRequest,
  Chat,
  DeleteReferenceDocumentRequest,
  EnhanceTextRequest,
  GenerateSummaryRequest,
  GetReferenceDocumentRequest,
  IdentifySpeakersRequest,
  MessageRequest,
  ScenarioReportGenerateRequest,
  ActorGoalEvaluationRequest,
  RoadmapOpportunityBulkUpsertRequest,
  RoadmapOpportunityUpsertRequest,
  RoadmapSimilarOpportunitiesRequest,
  SearchReferenceDocumentsRequest,
  TagPositivityRatingsRequest,
  TranscribeAudioRequest,
  UpdateReferenceDocumentRequest,
} from '../dto/ai.request.dto';
import { PromptSharedService } from '../../prompt/service/prompt-shared.service';
import { SkillExperimentRouterService } from '../../skill-experiment/service/skill-experiment-router.service';
import {
  ALLY_AI_PROMPT_PREFIX,
  ALLY_AI_LEARN_PROMPT_PREFIX,
} from '../../learn/constants/scenario-session.constants';
import {
  AddReferenceDocumentResponse,
  DeleteReferenceDocumentResponse,
  EnhanceTextResponse,
  GenerateSummaryResponse,
  GetReferenceDocumentResponse,
  IdentifySpeakersResponse,
  RoadmapOpportunityBulkUpsertResponse,
  RoadmapOpportunityDeleteResponse,
  RoadmapOpportunityIdsResponse,
  RoadmapOpportunityUpsertResponse,
  RoadmapSimilarOpportunitiesResponse,
  SearchReferenceDocumentsResponse,
  TagPositivityRatingsResponse,
  TranscribeAudioResponse,
  UpdateReferenceDocumentResponse,
} from '../dto/ai.response.dto';
import { ScribeSessionMode } from 'src/common/constants/chat.constants';

/**
 * Append the corpus to a chunk-index endpoint.
 *
 * A query parameter rather than a body field so it reads the same on the POSTs and on the
 * DELETE, which has no body at all — one shape for every route means there is no route where
 * passing it is awkward and therefore tempting to skip.
 */
function withCorpus(endpoint: string, corpus: KnowledgeCorpus): string {
  const separator = endpoint.includes('?') ? '&' : '?';
  return `${endpoint}${separator}corpus=${encodeURIComponent(corpus)}`;
}

/** The prompts a live-chat nudge renders in ally-ai. */
const NUDGE_PROMPT_CODES = ['ally_ai_nudge_nudge'] as const;

/**
 * The prompts ally-ai's transcription pipeline renders (Gemini transcription,
 * diarization, the summary or dictation summary and its condense step for long
 * transcripts, counselor analysis). Sent on the queue message, which has a size
 * cap, so only these. Must match ally-ai's PIPELINE_PROMPT_CODES.
 */
export const TRANSCRIPTION_PIPELINE_PROMPT_CODES = [
  'ally_ai_audio_gemini_transcription',
  'ally_ai_audio_diarization',
  'ally_ai_summary_summary',
  'ally_ai_summary_dictation_summary',
  'ally_ai_summary_condense_chunk',
  'ally_ai_analysis_counselor_analysis',
  // Scribe v2 note harness (shadow runs for tenants that have it on).
  'ally_ai_scribe_note_generate',
  'ally_ai_scribe_note_map_segment',
  'ally_ai_scribe_note_repair',
  'ally_ai_scribe_note_speaker_roles',
] as const;

/** ally-ai's `/agent/instructions` answer (chunk 20d-2). */
export interface AgentInstructions {
  full: string;
  parts: { layer: string; text: string; owner: boolean }[];
  placeholders: Record<string, string>;
  search: Record<string, number>;
}

@Injectable()
export class AiService {
  logger = LoggerService.getInstance(AiService.name);
  private readonly alertThresholdTimeout = 3 * 60 * 1000; // 3 minutes
  private readonly maxTimeout = 5 * 60 * 1000; // 5 minutes
  /** CM1: the live crisis classifier's failure rate (one per process). */
  private readonly crisisHealth = new CrisisClassifierHealth();

  constructor(
    private config: AppConfigService,
    private eventEmitter: EventEmitter2,
    private promptSharedService: PromptSharedService,
    private skillExperiments: SkillExperimentRouterService,
    @Optional() private readonly dataSource?: DataSource,
    // MESH1: the route ticket for ally-ai's router. Optional for specs (no ticket: today's path).
    @Optional() private readonly routeTicket?: RouteTicketService,
  ) {}

  /** MESH1: the route ticket header, or nothing (today's path in ally-ai). */
  private async routeHeaders(): Promise<Record<string, string>> {
    return this.routeTicket ? this.routeTicket.headers() : {};
  }

  async transcribeAudioFromBuffer(audioBuffer: Buffer): Promise<string> {
    try {
      const response = await this.makeRequest<{ text: string }, Buffer>(
        'transcribe',
        audioBuffer,
        true,
        'post',
        { 'Content-Type': 'audio/webm' },
      );

      this.logger.debug(`Transcription received: ${response.text}`);
      return response.text; // Assuming API returns `{ text: "..." }`
    } catch (error) {
      // Was `throw new Error(...)`, which the exception filter always turned
      // into a 500 — discarding the 502/503/429/4xx ally-ai had just told us.
      // makeRequest has already logged the failure in full detail.
      throw aiFailureToHttpException(error, 'transcription');
    }
  }

  /**
   * Ask ally-ai whether the counsellor should be nudged.
   *
   * FAILS LOUDLY, and that is the whole point of this method's shape. It used to
   * call `makeRequest` without `throwError`, so every ally-ai failure came back
   * as `{}` with a 200 OK — which the frontend cannot distinguish from the
   * ordinary, extremely common "no nudge needed" answer. A dead AI service
   * looked exactly like a calm conversation, to the counsellor AND to us, and
   * this method's own try/catch was unreachable code.
   *
   * Modelled on `enhance()` below.
   *
   * `undefined` (not an exception) remains the answer when ally-ai is not
   * configured at all: that is a deployment without the feature, not a failure.
   */
  async getNudge(
    newMessage: string,
    chat_history: MessageRequest[],
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    requireNudge = false,
  ) {
    if (!this.config.ai.apiUrl) {
      return;
    }
    try {
      const response = await this.makeRequest<NudgeResponse, NudgeRequest>(
        ENDPOINTS.CONVERSATION,
        {
          latest_message: newMessage,
          chat_history: chat_history,
          //force_nudge: requireNudge,
          // The nudge prompt's live text from the Skills Store.
          prompts: await this.getPromptOverrides(NUDGE_PROMPT_CODES),
        },
        true,
      );
      return response; // Assuming API returns `{ nudge: "..." }`
    } catch (error) {
      throw aiFailureToHttpException(error, 'nudge');
    }
  }

  /**
   * Label who said what in a scribe transcript.
   *
   * Same fix as `getNudge` above: without `throwError` this returned `{}` on any
   * ally-ai failure, and a caller reading `response.speakers` off an empty
   * object silently produced an unlabelled transcript instead of an error.
   */
  async identifySpeakersFromConversation(chatHistory: Chat[]) {
    try {
      const prompts = await this.getPromptOverrides();
      const request: IdentifySpeakersRequest = {
        chat_history: chatHistory,
        prompts,
      };
      const response = await this.makeRequest<
        IdentifySpeakersResponse,
        IdentifySpeakersRequest
      >(ENDPOINTS.IDENTIFY_SPEAKERS, request, true);
      return response;
    } catch (error) {
      throw aiFailureToHttpException(error, 'speaker identification');
    }
  }

  /**
   * `options` exists for callers whose history is PHI that must stay out of
   * debug logs (the text helpline): `redactBody` suppresses the request and
   * response bodies, `timeoutMs` caps a call made off a user's path.
   */
  @RetryOnFail(3, 1000)
  async generateSummaryAndTags(
    messages: MessageRequest[],
    mode?: ScribeSessionMode,
    keys?: string[],
    keyDescriptions?: Record<string, string>,
    options: { redactBody?: boolean; timeoutMs?: number } = {},
  ) {
    const prompts = await this.getPromptOverrides();
    const request: GenerateSummaryRequest = {
      chat_history: messages,
      prompts,
      mode,
      ...(keys && { keys }),
      ...(keyDescriptions && { key_descriptions: keyDescriptions }),
    };
    let response: GenerateSummaryResponse;
    try {
      response = await this.makeRequest<
        GenerateSummaryResponse,
        GenerateSummaryRequest
      >(
        ENDPOINTS.SUMMARY,
        request,
        true,
        'post',
        undefined,
        false,
        options.timeoutMs,
        options.redactBody === true,
      );
    } catch (error) {
      this.logger.error(`AI Service Error: ${error.message}`);
      return;
    }
    return response;
  }

  /**
   * Text helpline risk classifier (docs/text-helpline.md §9.2 step 2).
   *
   * 3 s and NO retry: it runs on every talker message, off the delivery path,
   * and the keyword screen has already run — a slow classifier is worth less
   * than a prompt "unavailable". Throws on transport failure (the caller maps
   * that to `failed`); ally-ai itself answers 200 with `failed: true` when the
   * model call fails. redactBody=true: the payload is a person in distress's
   * own words.
   */
  /**
   * Ally Storypot's script and storyboard agent (ally-ai /storypot/*). One method for
   * all of its jobs: each answers 200 and reports a failure in `meta.failed`, and a
   * call that does not answer at all is thrown as a classified upstream error.
   * redactBody=true: the payload is an organisation's own script and ingredients.
   */
  async storypotAgent<R, T extends object>(
    endpoint: string,
    request: T,
    method: 'get' | 'post' = 'post',
    timeoutMs = 120_000,
  ): Promise<R> {
    return this.makeRequest<R, T>(
      endpoint,
      request,
      true,
      method,
      undefined,
      false,
      timeoutMs,
      true,
      false,
    );
  }

  async classifyHelplineRisk(
    request: HelplineRiskRequest,
  ): Promise<HelplineRiskResponse> {
    return this.makeRequest<HelplineRiskResponse, HelplineRiskRequest>(
      ENDPOINTS.HELPLINE_RISK,
      request,
      true,
      'post',
      undefined,
      false,
      3_000,
      true,
    );
  }

  /**
   * Text helpline copilot turn: suggested replies, stage and an optional
   * nudge for the LISTENER (never shown to a talker). 6 s, no retry — a
   * suggestion that arrives late is a suggestion for a moment that has
   * passed. redactBody=true.
   */
  async generateHelplineTurn(
    request: HelplineTurnRequest,
  ): Promise<HelplineTurnResponse> {
    return this.makeRequest<HelplineTurnResponse, HelplineTurnRequest>(
      ENDPOINTS.HELPLINE_TURN,
      request,
      true,
      'post',
      undefined,
      false,
      6_000,
      true,
    );
  }

  async generateTagPositivityRatings(tags: string[]) {
    const prompts = await this.getPromptOverrides();
    const request: TagPositivityRatingsRequest = {
      tags: tags,
      prompts,
    };
    // This call sits inside the scribe save flow — cap it well below the
    // 5-minute default so a slow/dead AI service fails fast and the client
    // can fall back to neutral ratings instead of hanging the save.
    const response = await this.makeRequest<
      TagPositivityRatingsResponse,
      TagPositivityRatingsRequest
    >(
      ENDPOINTS.TAG_POSITIVITY_RATINGS,
      request,
      false,
      'post',
      undefined,
      false,
      15_000,
    );
    return response;
  }

  async addReferenceDocument(document: AddReferenceDocumentRequest) {
    const request = {
      ...document,
    };
    const response = await this.makeRequest<
      AddReferenceDocumentResponse,
      AddReferenceDocumentRequest
    >(ENDPOINTS.ADD_REFERENCE_DOCUMENT, request, true);
    return response;
  }

  async searchReferenceDocuments(
    searchRequest: SearchReferenceDocumentsRequest,
  ) {
    const response = await this.makeRequest<
      SearchReferenceDocumentsResponse,
      SearchReferenceDocumentsRequest
    >(ENDPOINTS.SEARCH_REFERENCE_DOCUMENTS, searchRequest, true);
    return response;
  }

  // ── Product Roadmap semantic duplicate detection ──────────────────────────
  // ally-ai owns the `RoadmapOpportunity` Weaviate collection. The EXPLICIT timeouts below
  // are not optional: makeRequest defaults to this.maxTimeout (5 MINUTES), and a five-minute
  // hang on the opportunity-create path would be catastrophic for a feature whose whole
  // contract is "best-effort" — an opportunity must save even when ally-ai is down.

  /** Idempotent: the Weaviate object uuid IS the opportunity id. 8s — a write nobody waits on. */
  async upsertRoadmapOpportunity(request: RoadmapOpportunityUpsertRequest) {
    return this.makeRequest<
      RoadmapOpportunityUpsertResponse,
      RoadmapOpportunityUpsertRequest
    >(
      `${ENDPOINTS.ROADMAP_OPPORTUNITY_UPSERT}/${request.opportunity_id}`,
      request,
      true,
      'put',
      undefined,
      false,
      8_000,
    );
  }

  /**
   * MANDATORY on soft delete and on merge. Postgres reads filter on deletedAt IS NULL but
   * Weaviate has no idea, so a skipped delete means duplicate-detection proposes a deleted
   * opportunity forever.
   */
  async deleteRoadmapOpportunity(opportunityId: string) {
    return this.makeRequest<RoadmapOpportunityDeleteResponse, undefined>(
      `${ENDPOINTS.ROADMAP_OPPORTUNITY_DELETE}/${opportunityId}`,
      undefined,
      true,
      'delete',
      undefined,
      false,
      8_000,
    );
  }

  /** 15s — a user IS waiting on this one (duplicate check while typing a new opportunity). */
  async findSimilarRoadmapOpportunities(
    request: RoadmapSimilarOpportunitiesRequest,
  ) {
    return this.makeRequest<
      RoadmapSimilarOpportunitiesResponse,
      RoadmapSimilarOpportunitiesRequest
    >(
      ENDPOINTS.ROADMAP_OPPORTUNITY_SEARCH,
      request,
      true,
      'post',
      undefined,
      false,
      15_000,
    );
  }

  // ── WhatsApp Q&A knowledge corpus ──────────────────────────────────────────
  // ally-ai owns the chunk collections; ally-be's Postgres is the system of record.
  //
  // Every one of these takes a `corpus`, which ally-ai resolves to that corpus's own Weaviate
  // collection — one per corpus, not one collection with a scope argument. That is what makes the
  // boundary structural: there is no filter to leave unset, so one corpus's document can never be
  // retrieved for another's consumer. See ally-ai migration 005 for why (a similarity
  // threshold only means something against one chunk-size distribution; filtered ANN search is
  // weaker than unfiltered; and re-chunking one corpus must not touch the other's live index).
  //
  // Every call here passes an EXPLICIT timeout for the same reason as the roadmap block above:
  // makeRequest defaults to 5 minutes, which is far longer than any of these paths can afford.

  /**
   * Index a batch of chunks (64 at a time; a 300-page PDF is ~500 chunks ≈ 8 calls).
   *
   * 120s: each call embeds up to 64 passages in one OpenAI request and then writes them, and it
   * runs inside the ingest SQS consumer rather than on a user-facing path. Still bounded well
   * under the consumer's visibility timeout so a hang cannot cause a redelivery mid-write.
   *
   * Returns per-chunk succeeded/failed — never throws for a per-item problem — so the caller can
   * advance indexedChunkCount and retry only what actually failed.
   */
  async bulkUpsertKnowledgeChunks(
    request: KnowledgeChunkBulkUpsertRequest,
    corpus: KnowledgeCorpus,
    /** MESH3: another model's collection (3-large); absent: the corpus's own (3-small). */
    embeddingModel?: string,
  ) {
    const url = withCorpus(ENDPOINTS.KNOWLEDGE_CHUNK_BULK_UPSERT, corpus);
    return this.makeRequest<
      KnowledgeChunkBulkUpsertResponse,
      KnowledgeChunkBulkUpsertRequest
    >(
      embeddingModel
        ? `${url}&embedding_model=${encodeURIComponent(embeddingModel)}`
        : url,
      request,
      true,
      'post',
      undefined,
      false,
      120_000,
    );
  }

  /**
   * Remove every chunk of one document. MANDATORY before writing a new chunk version.
   *
   * Skipping it leaves the previous generation retrievable, which after an edit means the bot can
   * answer with — and cite — text the document no longer contains.
   */
  async deleteKnowledgeChunksByDocument(
    documentId: string,
    corpus: KnowledgeCorpus,
  ) {
    return this.makeRequest<KnowledgeChunkDeleteResponse, undefined>(
      withCorpus(
        `${ENDPOINTS.KNOWLEDGE_CHUNK_DELETE_BY_DOCUMENT}/${documentId}`,
        corpus,
      ),
      undefined,
      true,
      'delete',
      undefined,
      false,
      30_000,
    );
  }

  /**
   * Assistant book (P2): remove one chunk's vector (a chunk deleted by hand, or the old vector of
   * an edit, which is a new object under a new id). `deleted: false` means it was not indexed.
   */
  async deleteKnowledgeChunk(chunkId: string, corpus: KnowledgeCorpus) {
    return this.makeRequest<{ chunk_id: string; deleted: boolean }, undefined>(
      withCorpus(`${ENDPOINTS.KNOWLEDGE_CHUNK_ONE}/${chunkId}`, corpus),
      undefined,
      true,
      'delete',
      undefined,
      false,
      30_000,
    );
  }

  /**
   * Assistant book (P9): delete one document's RETIRED chunks, and only those: the purge, once
   * the 7-day Undo window of a live regroup or migration has passed. Live and staged chunks are
   * never matched (ally-ai filters on state = retired). 0 is a legitimate count.
   */
  async deleteRetiredKnowledgeChunks(
    documentId: string,
    corpus: KnowledgeCorpus,
  ) {
    return this.makeRequest<
      { document_id: string; deleted: number },
      undefined
    >(
      withCorpus(
        `${ENDPOINTS.KNOWLEDGE_CHUNK_SET_STATE}/${documentId}/retired`,
        corpus,
      ),
      undefined,
      true,
      'delete',
      undefined,
      false,
      60_000,
    );
  }

  /**
   * Assistant book (P2): activate or retire a document's chunks, optionally one version. P7:
   * or every version but one (`exceptChunkVersion`), which includes chunks written before
   * ally-ai migration 011 with no version at all.
   */
  async setKnowledgeDocumentState(
    documentId: string,
    state: 'live' | 'staged' | 'retired',
    corpus: KnowledgeCorpus,
    chunkVersion?: number,
    exceptChunkVersion?: number,
  ) {
    return this.makeRequest<
      { document_id: string; updated: number },
      { state: string; chunk_version?: number; except_chunk_version?: number }
    >(
      withCorpus(
        `${ENDPOINTS.KNOWLEDGE_CHUNK_SET_STATE}/${documentId}/state`,
        corpus,
      ),
      {
        state,
        ...(chunkVersion !== undefined ? { chunk_version: chunkVersion } : {}),
        ...(exceptChunkVersion !== undefined
          ? { except_chunk_version: exceptChunkVersion }
          : {}),
      },
      true,
      'put',
      undefined,
      false,
      60_000,
    );
  }

  /**
   * Assistant book (K7, K8): search one assistant's documents by meaning. Scoped by the
   * required document ids; live chunks only; metered (`usage-context.ts`).
   */
  async searchKnowledgeChunks(
    request: KnowledgeChunkSearchRequest,
    corpus: KnowledgeCorpus,
  ) {
    return this.makeRequest<
      { hits: KnowledgeChunkSearchHit[] },
      KnowledgeChunkSearchRequest
    >(
      withCorpus(ENDPOINTS.KNOWLEDGE_CHUNK_SEARCH, corpus),
      request,
      true,
      'post',
      undefined,
      false,
      20_000,
    );
  }

  /**
   * Retarget an indexed document at one, some or all organisations.
   *
   * 60s: this is a paged sweep that updates one Weaviate object per chunk, so a 300-page book is
   * hundreds of small writes rather than one call. Still an admin-path operation, not a
   * request-path one — nothing a worker is waiting on depends on it.
   *
   * A failure MUST be surfaced to the admin rather than swallowed. The half-applied state is the
   * dangerous one: some passages of a document still answer for an organisation that was just
   * removed from it, which is invisible from every screen except the one that reported success.
   */
  async setKnowledgeChunkAudience(
    documentId: string,
    request: KnowledgeChunkAudienceRequest,
  ) {
    return this.makeRequest<
      KnowledgeChunkAudienceResponse,
      KnowledgeChunkAudienceRequest
    >(
      `${ENDPOINTS.KNOWLEDGE_CHUNK_SET_AUDIENCE}/${documentId}/audience`,
      request,
      true,
      'put',
      undefined,
      false,
      60_000,
    );
  }

  /**
   * Drop the whole Weaviate collection of a retired corpus (the character corpus's
   * `CharacterChunk`, the Ally guide's `GuideLibraryChunk`, Debrief's `DebriefKnowledgeChunk`).
   * Called once, by the confirmed platform-admin retirement after the corpus
   * has been distilled or copied into the Context Library. `deleted: false` means it was already gone.
   */
  async dropRetiredKnowledgeCollection(collection: string) {
    const params = new URLSearchParams({ collection, confirm: collection });
    return this.makeRequest<{ deleted: boolean }, undefined>(
      `${ENDPOINTS.KNOWLEDGE_CHUNK_RETIRED_COLLECTION}?${params.toString()}`,
      undefined,
      true,
      'delete',
      undefined,
      false,
      60_000,
    );
  }

  // ── Context Library index ─────────────────────────────────────────────────
  // The derived Weaviate index for `cl_chunks`. Every call names one versioned collection
  // (`Ctx<Collection>_v{N}`); ally-ai refuses any other name. Explicit timeouts, as above.

  /** Index up to 100 chunks; per-item failures come back in `failed`, never thrown. */
  async contextChunksBulkUpsert(
    collection: string,
    items: ContextChunkUpsertItem[],
  ) {
    return this.makeRequest<
      ContextChunkBulkUpsertResponse,
      { items: ContextChunkUpsertItem[] }
    >(
      `${ENDPOINTS.CONTEXT_CHUNK_BULK_UPSERT}?collection=${encodeURIComponent(collection)}`,
      { items },
      true,
      'post',
      undefined,
      false,
      120_000,
    );
  }

  async contextChunksDelete(collection: string, chunkIds: string[]) {
    return this.makeRequest<{ deleted: number }, { chunk_ids: string[] }>(
      `${ENDPOINTS.CONTEXT_CHUNK_DELETE}?collection=${encodeURIComponent(collection)}`,
      { chunk_ids: chunkIds },
      true,
      'post',
      undefined,
      false,
      30_000,
    );
  }

  /** One page of indexed ids with their text hashes, for reconciliation. */
  async contextChunksIds(
    collection: string,
    after?: string | null,
    limit = 200,
  ) {
    const params = new URLSearchParams({ collection, limit: String(limit) });
    if (after) params.set('after', after);
    return this.makeRequest<ContextChunkIdsResponse, undefined>(
      `${ENDPOINTS.CONTEXT_CHUNK_IDS}?${params.toString()}`,
      undefined,
      true,
      'get',
      undefined,
      false,
      30_000,
    );
  }

  /**
   * Run every query against every requested retriever and return each ranked list
   * separately; fusion happens in ally-be so each signal can be logged and tuned.
   * `sensitive` redacts the body from logs (a learner's or an admin's own words).
   */
  async contextChunksSearch(
    collection: string,
    request: ContextChunkSearchRequest,
    sensitive = false,
  ) {
    return this.makeRequest<
      ContextChunkSearchResponse,
      ContextChunkSearchRequest
    >(
      `${ENDPOINTS.CONTEXT_CHUNK_SEARCH}?collection=${encodeURIComponent(collection)}`,
      request,
      true,
      'post',
      undefined,
      false,
      15_000,
      sensitive,
    );
  }

  /**
   * Embeddings with the index's own model, for platitude and duplicate checks and gap
   * clustering. `sensitive` keeps the texts out of request logs (a person's own words).
   */
  async contextEmbed(texts: string[], sensitive = false) {
    return this.makeRequest<ContextEmbedResponse, { texts: string[] }>(
      ENDPOINTS.CONTEXT_CHUNK_EMBED,
      { texts },
      true,
      'post',
      undefined,
      false,
      60_000,
      sensitive,
    );
  }

  /** Drop a whole index version after a blue/green switch. Refused unless named twice. */
  async contextDeleteCollection(collection: string) {
    const params = new URLSearchParams({ collection, confirm: collection });
    return this.makeRequest<{ deleted: boolean }, undefined>(
      `${ENDPOINTS.CONTEXT_CHUNK_COLLECTION}?${params.toString()}`,
      undefined,
      true,
      'delete',
      undefined,
      false,
      60_000,
    );
  }

  /**
   * Answer a worker's question from the corpus, or decline.
   *
   * 25s, and that number is load-bearing rather than cautious: this runs inside the WhatsApp
   * inbound SQS consumer, whose visibility timeout is 60s. Left at the 5-minute default, a slow
   * ally-ai would outlive the visibility window, SQS would redeliver the message, and the worker
   * would be answered twice — the worst failure mode this pipeline has.
   *
   * redactBody=true: the payload is the worker's question.
   *
   * RETRY BUDGET — 40s, and it is derived, not chosen. The SQS visibility window
   * is 60s; the provider send that follows this call is capped at 15s; so about
   * 40s is all that can be spent here without risking the redelivery this
   * pipeline fears most. `RetryOnFail(3, 1000)` — which is what its siblings
   * use — would allow 3 × 25s + backoff ≈ 78s and blow straight through it,
   * which is why this uses the budget-aware decorator instead. In practice that
   * means a fast failure (ally-ai refusing the connection, a 502 from its model
   * provider) gets one cheap retry, while a 25s timeout does not — a second
   * full-length request at an already-overloaded service buys nothing and would
   * cost the window.
   */
  @RetryWithinBudget({
    attempts: KNOWLEDGE_ANSWER_LIMITS.attempts,
    delayMs: KNOWLEDGE_ANSWER_LIMITS.delayMs,
    budgetMs: KNOWLEDGE_ANSWER_LIMITS.budgetMs,
    shouldRetry: isRetryableAiFailure,
    label: 'answerKnowledgeQuestion',
  })
  async answerKnowledgeQuestion(request: KnowledgeAnswerRequest) {
    return this.postKnowledge<KnowledgeAnswerResponse, KnowledgeAnswerRequest>(
      ENDPOINTS.KNOWLEDGE_AGENT_ANSWER,
      request,
      { timeoutMs: KNOWLEDGE_ANSWER_LIMITS.attemptMs },
    );
  }

  /**
   * The LLM crisis classifier — the second layer of the safety net.
   *
   * Run CONCURRENTLY with `answerKnowledgeQuestion`, so it adds no latency to the ordinary reference
   * question, which is what the overwhelming majority of messages are. A positive verdict discards
   * the answer that came back alongside it.
   *
   * 6 s in all (`CRISIS_CHECK_LIMITS`), far less than the answer call's 25 s: this is one
   * small-model classification, and the pair runs inside the same SQS visibility window. A
   * classifier that hangs must not be what pushes the whole message past it. A timeout here is
   * survivable only where the keyword rules cover the language, and they cover English and a little
   * Hindi, so a slow verdict gets a second request (a hedge) inside the 6 s rather than none.
   *
   * redactBody=true: the payload is the worker's message.
   */
  async checkWhatsAppCrisis(
    request: CrisisCheckRequest,
    options: { onLate?: (verdict: CrisisCheckResponse) => void } = {},
  ): Promise<CrisisCheckResponse> {
    // CM1: count every outcome; a high failure rate (a shut-down model, an expired key) alerts.
    let failed = true;
    try {
      const verdict = await this.checkWhatsAppCrisisWithRetry(request, options);
      failed = Boolean(verdict?.failed);
      return verdict;
    } finally {
      this.recordCrisisOutcome(failed);
    }
  }

  /** CM1: one alert, throttled, with counts only: never the message. */
  private recordCrisisOutcome(failed: boolean): void {
    const alert = this.crisisHealth.record(failed);
    if (!alert) return;
    this.eventEmitter.emit('exception', {
      statusCode: 500,
      timestamp: new Date().toISOString(),
      path: ENDPOINTS.KNOWLEDGE_AGENT_CRISIS_CHECK,
      message:
        `${alert.failed} of ${alert.total} crisis checks failed in the last ` +
        `${alert.windowMinutes} min; only the keyword rules are catching crises. ` +
        'Check the classifier model (KNOWLEDGE_AGENT__CRISIS_MODEL, the Skills Store row) and the key',
      type: 'Crisis classifier failing',
    } as NotificationErrorType);
  }

  private async checkWhatsAppCrisisWithRetry(
    request: CrisisCheckRequest,
    { onLate }: { onLate?: (verdict: CrisisCheckResponse) => void } = {},
  ): Promise<CrisisCheckResponse> {
    // Chunk H1: one attempt of up to 6 s (24 Nov; it was 4 s, which cut slow verdicts off under
    // load), and a second request only inside what is left of 6 s, so a finished reply never waits
    // more than 6 s for the verdict. 11 Dec: the second request starts beside a slow first one
    // (`hedgeAfterMs`) instead of after it fails, and the first verdict that answers wins. A fast
    // failure (ally-ai refused, or answered `failed`) still gets it at once.
    const { attemptMs, retryDelayMs, budgetMs, minRetryMs, hedgeAfterMs } =
      CRISIS_CHECK_LIMITS;
    const startedAt = Date.now();
    const leftMs = () => budgetMs - (Date.now() - startedAt);
    const attempt = (timeoutMs: number) =>
      this.postKnowledge<CrisisCheckResponse, CrisisCheckRequest>(
        ENDPOINTS.KNOWLEDGE_AGENT_CRISIS_CHECK,
        request,
        { timeoutMs },
      );
    // WA-A §0a: with `onLate`, the first request keeps listening past the budget. The turn still
    // gets a timeout at `attemptMs`, as before, and a verdict that answers later reaches `onLate`
    // (the engine flags and alerts on an at-risk one), with no paid call after the budget. Only
    // the first request listens late; a hedge ends inside the budget.
    const firstAttempt = (): Promise<CrisisCheckResponse> => {
      if (!onLate) return attempt(attemptMs);
      const long = attempt(attemptMs + CRISIS_CHECK_LIMITS.lateListenMs);
      return new Promise<CrisisCheckResponse>((resolve, reject) => {
        let settled = false;
        const timer = setTimeout(() => {
          settled = true;
          reject(
            new AiUpstreamError(
              `Crisis check timed out after ${attemptMs}ms; still listening`,
              ErrorCode.AI_SERVICE_TIMEOUT,
            ),
          );
          long.then(
            (verdict) => {
              if (verdict && !verdict.failed) onLate(verdict);
            },
            () => undefined,
          );
        }, attemptMs);
        timer.unref?.();
        long.then(
          (verdict) => {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            resolve(verdict);
          },
          (error: unknown) => {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            reject(error);
          },
        );
      });
    };
    const first = settleCrisisCheck(firstAttempt());
    let hedgeTimer: NodeJS.Timeout | undefined;
    const hedge = new Promise<'hedge'>((resolve) => {
      hedgeTimer = setTimeout(() => resolve('hedge'), hedgeAfterMs);
      hedgeTimer.unref?.();
    });
    const early = await Promise.race([first, hedge]);
    clearTimeout(hedgeTimer);

    if (early !== 'hedge') {
      // The first request ended before the hedge was due: a verdict, or a fast failure.
      if (answered(early)) return early.verdict;
      if ('error' in early && !isRetryableAiFailure(early.error)) {
        throw early.error;
      }
      const left = leftMs() - retryDelayMs;
      if (left < minRetryMs) return unwrapCrisisCheck(early);
      await new Promise((resolve) => setTimeout(resolve, retryDelayMs));
      return unwrapCrisisCheck(
        await settleCrisisCheck(attempt(Math.min(attemptMs, left))),
      );
    }

    // No verdict yet: a second request beside the first, so one slow request is not the message's
    // only chance. Both end inside the budget; the first verdict that answers wins.
    const left = leftMs();
    if (left < minRetryMs) return unwrapCrisisCheck(await first);
    const second = settleCrisisCheck(attempt(Math.min(attemptMs, left)));
    return unwrapCrisisCheck(await firstAnsweredOf([first, second]));
  }

  /**
   * Answer through the Agents v2 engine (ally-ai `/agent/run`).
   *
   * ONE attempt, 25s (the answer call's per-attempt timeout). The engine falls back to
   * `/knowledge-agent/answer` when this fails, and that fallback IS the retry — retrying here too
   * would spend the SQS window twice before v1 even started.
   *
   * No Slack alert from here (`alertOnFailure=false`): the engine raises one throttled
   * "agent runtime degraded" alert per bot and reason. The failure is still logged.
   *
   * redactBody=true: the payload is the person's question.
   */
  /**
   * WA-A §1: the transcript of a WhatsApp voice note. One attempt, 25 s (ally-ai's own providers
   * time out at 20 s), inside the inbound message's SQS window. The audio goes to a speech
   * provider only, never a language model. Throws on failure; the caller sends the fixed
   * "please type it" line and keeps the message. No Slack alert: a failed note is answered.
   */
  async transcribeVoiceNote(
    audio: Buffer,
    mimeType: string,
  ): Promise<VoiceNoteTranscript> {
    return this.postKnowledge<
      VoiceNoteTranscript,
      { audio_base64: string; mime_type: string }
    >(
      ENDPOINTS.VOICE_NOTE_TRANSCRIBE,
      { audio_base64: audio.toString('base64'), mime_type: mimeType },
      { timeoutMs: 25_000, alertOnFailure: false },
    );
  }

  /**
   * Which memory lines a health assistant may keep (chunk 8a). One attempt, 5s: it runs after the
   * reply, and the caller keeps nothing when it fails or times out. The body is what the person
   * said, so it is never logged.
   */
  async checkMemoryLines(request: MemoryCheckRequest) {
    return this.postKnowledge<MemoryCheckResponse, MemoryCheckRequest>(
      ENDPOINTS.AGENT_MEMORY_CHECK,
      request,
      { timeoutMs: 5_000, alertOnFailure: false },
    );
  }

  /**
   * A chat's new rolling summary (chunk 8a). One attempt, 15s, after the reply: the caller keeps
   * the old summary when it fails, and the next reply tries again.
   */
  async summarizeConversation(request: ConversationSummaryRequest) {
    return this.postKnowledge<
      ConversationSummaryResponse,
      ConversationSummaryRequest
    >(ENDPOINTS.AGENT_CONVERSATION_SUMMARY, request, {
      timeoutMs: 15_000,
      alertOnFailure: false,
    });
  }

  /**
   * The owner's "How it works" (chunk 20d-2): the instructions a run would start from, built by
   * ally-ai's own prompt code from the same body `runAgent` sends. No model call. Additive.
   */
  async agentInstructions(
    request: AgentRunRequest,
  ): Promise<AgentInstructions> {
    return this.postKnowledge<AgentInstructions, AgentRunRequest>(
      ENDPOINTS.AGENT_INSTRUCTIONS,
      request,
      { timeoutMs: 10_000, alertOnFailure: false },
    );
  }

  /** The builder's safety check on text an owner typed into their instructions (chunk 20d-2). */
  async checkOwnerText(
    text: string,
  ): Promise<{ refused: string | null; warning: string | null }> {
    return this.postKnowledge<
      { refused: string | null; warning: string | null },
      { text: string }
    >(
      ENDPOINTS.AGENT_INSTRUCTIONS_CHECK,
      { text },
      {
        timeoutMs: 10_000,
        alertOnFailure: false,
      },
    );
  }

  /** The model judge on owner text at Apply (after the regex first pass). `failed` means it could not run. */
  async judgeOwnerText(
    text: string,
    rules: string[],
  ): Promise<{
    conflict: boolean;
    rule: number | null;
    reason_en: string | null;
    reason_hi: string | null;
    failed: boolean;
  }> {
    return this.postKnowledge<
      {
        conflict: boolean;
        rule: number | null;
        reason_en: string | null;
        reason_hi: string | null;
        failed: boolean;
      },
      { text: string; rules: string[] }
    >(
      ENDPOINTS.AGENT_INSTRUCTIONS_JUDGE,
      { text, rules },
      { timeoutMs: 15_000, alertOnFailure: false },
    );
  }

  /**
   * GR1: whether a reply followed one safety rule (Try it; a pack release's rule examples). Never
   * throws: a failure comes back as `failed` and not followed, so a rule is never passed unchecked.
   */
  async judgeRule(input: {
    rule: string;
    message: string;
    reply: string;
  }): Promise<{
    applies: boolean;
    followed: boolean;
    why: string | null;
    failed: boolean;
  }> {
    try {
      const prompts = await this.getPromptOverrides([
        'ally_ai_checkup_rule_judge',
      ]);
      return await this.postKnowledge<
        {
          applies: boolean;
          followed: boolean;
          why: string | null;
          failed: boolean;
        },
        typeof input & { prompts: unknown }
      >(
        ENDPOINTS.AGENT_RULES_JUDGE,
        { ...input, prompts },
        { timeoutMs: 15_000, alertOnFailure: false },
      );
    } catch {
      return { applies: false, followed: false, why: null, failed: true };
    }
  }

  /**
   * MESH1 nightly model check: grades one sampled reply (never a crisis reply). Call it inside
   * the bot's usage context, so the route ticket carries the bot's privacy level. Never throws:
   * `failed` means nothing is scored.
   */
  async judgeReply(input: {
    question: string;
    reply: string;
    sources: string[];
    language: string | null;
    judgedModel: string | null;
  }): Promise<{
    score: number | null;
    reasons: string[];
    judgeModel: string | null;
    judgeVersion: string | null;
    failed: boolean;
  }> {
    const none = {
      score: null,
      reasons: [],
      judgeModel: null,
      judgeVersion: null,
      failed: true,
    };
    try {
      const prompts = await this.getPromptOverrides([
        'ally_ai_quality_reply_judge',
      ]);
      const out = await this.postKnowledge<
        {
          score: number | null;
          reasons: string[];
          judge_model: string | null;
          judge_version: string | null;
          failed: boolean;
        },
        Record<string, unknown>
      >(
        ENDPOINTS.AGENT_REPLIES_JUDGE,
        {
          question: input.question,
          reply: input.reply,
          sources: input.sources,
          language: input.language,
          judged_model: input.judgedModel,
          prompts,
        },
        { timeoutMs: 30_000, alertOnFailure: false },
      );
      return {
        score: out.score ?? null,
        reasons: out.reasons ?? [],
        judgeModel: out.judge_model ?? null,
        judgeVersion: out.judge_version ?? null,
        failed: Boolean(out.failed) || out.score === null,
      };
    } catch {
      return none;
    }
  }

  /**
   * `signal` (Q3-fast Part 1): the crisis check decided first, so the reply no longer waits for
   * this run; aborting stops waiting for it.
   */
  async runAgent(request: AgentRunRequest, signal?: AbortSignal) {
    return this.postKnowledge<AgentRunResponse, AgentRunRequest>(
      ENDPOINTS.AGENT_RUN,
      request,
      {
        // ally-ai's cap plus a margin, so ally-ai always ends the run first (chunk H1).
        timeoutMs:
          (request.run_timeout_s ?? AGENT_RUN_LIMITS.waitedCapS) * 1000 +
          AGENT_RUN_LIMITS.marginMs,
        alertOnFailure: false,
        signal,
      },
    );
  }

  /**
   * `runAgent`, streamed (ally-ai `/agent/run/stream`): the run's live events go to `onEvent` as
   * they arrive, and the stream's `final` is returned — the same body `runAgent` returns, so the
   * caller treats both alike. Preview only; WhatsApp can't show a stream.
   *
   * Fails like `runAgent` does, as an `AiUpstreamError`, so the same v1 fallback follows: ally-ai's
   * `error: timeout` or our own 22s deadline is `AI_SERVICE_TIMEOUT`, any other error event or a
   * stream that ends without `final` is a 502. `signal` (the client went away) cancels the request,
   * and with it the run.
   *
   * The body is the person's question, so it is never logged.
   */
  async runAgentStreaming(
    request: AgentRunRequest,
    onEvent: (event: AgentStreamEvent) => void,
    signal?: AbortSignal,
  ): Promise<AgentRunResponse> {
    return this.streamSse<AgentRunResponse, AgentStreamEvent>(
      ENDPOINTS.AGENT_RUN_STREAM,
      request,
      {
        // ally-ai's cap plus a margin (chunk H1), and the stream ends after a silence.
        deadlineMs:
          (request.run_timeout_s ?? AGENT_RUN_LIMITS.streamedCapS) * 1000 +
          AGENT_RUN_LIMITS.marginMs,
        silenceMs: AGENT_RUN_LIMITS.silenceMs,
        what: 'agent run',
      },
      onEvent,
      signal,
    );
  }

  /**
   * One onboarding builder step (chunk 20a), streamed: `status` and `token` events, then the
   * proposal. ally-ai caps a step at 45s (`BUILDER__STEP_TIMEOUT_SECONDS`), so its own
   * `error: timeout` arrives before this deadline does.
   */
  async runBuilderStepStreaming(
    request: BuilderStepRequest,
    onEvent: (event: BuilderStreamEvent) => void,
    signal?: AbortSignal,
  ): Promise<BuilderStepResponse> {
    return this.streamSse<BuilderStepResponse, BuilderStreamEvent>(
      ENDPOINTS.BUILDER_STEP_STREAM,
      request,
      { deadlineMs: BUILDER_LIMITS.stepMs, what: 'builder step' },
      onEvent,
      signal,
    );
  }

  /**
   * Grade one checkup question (chunk 20a-2): the case and what the engine did go in, one verdict
   * comes back. The same grader serves the Checkup, the eval suites and the scorecard.
   *
   * redactBody=true: the payload holds the question and the reply. No Slack alert: a failed grade
   * is recorded on the result and the run carries on.
   */
  async gradeCheckup(
    request: CheckupGradeRequest,
  ): Promise<CheckupGradeResponse> {
    return this.postKnowledge<CheckupGradeResponse, CheckupGradeRequest>(
      ENDPOINTS.CHECKUP_GRADE,
      request,
      { timeoutMs: CHECKUP_GRADE_TIMEOUT_MS, alertOnFailure: false },
    );
  }

  /**
   * Change by chat (chunk 20a-2): the owner's request as a proposed before and after. Nothing is
   * applied here. redactBody=true: the payload is the assistant's settings and the owner's words.
   */
  async proposeChange(
    request: BuilderChangeRequest,
  ): Promise<BuilderChangeResponse> {
    return this.postKnowledge<BuilderChangeResponse, BuilderChangeRequest>(
      ENDPOINTS.BUILDER_CHANGE,
      request,
      { timeoutMs: BUILDER_LIMITS.stepMs, alertOnFailure: false },
    );
  }

  /**
   * Checkup questions from what we learned (chunk 20a-2): each keeps the ids of the facts that
   * answer it. redactBody=true: the payload is the business's own details.
   */
  async writeCheckupQuestions(
    request: CheckupQuestionsRequest,
  ): Promise<CheckupQuestionsResponse> {
    return this.postKnowledge<
      CheckupQuestionsResponse,
      CheckupQuestionsRequest
    >(ENDPOINTS.CHECKUP_QUESTIONS, request, {
      timeoutMs: CHECKUP_GRADE_TIMEOUT_MS * 2,
      alertOnFailure: false,
    });
  }

  /**
   * "Suggest more questions" (chunk 20d-2): the same writer, told which questions the checkup
   * already asks so it offers new ones. Additive: `writeCheckupQuestions` is unchanged.
   */
  async suggestCheckupQuestions(
    request: CheckupQuestionsRequest & { exclude: string[] },
  ): Promise<CheckupQuestionsResponse> {
    return this.postKnowledge<
      CheckupQuestionsResponse,
      CheckupQuestionsRequest & { exclude: string[] }
    >(ENDPOINTS.CHECKUP_QUESTIONS, request, {
      timeoutMs: CHECKUP_GRADE_TIMEOUT_MS * 2,
      alertOnFailure: false,
    });
  }

  /**
   * Facts for "What we learned" from a batch of crawled pages. redactBody=true: the payload is
   * a business's site text, which can carry staff names, phones and emails.
   */
  async extractOnboardingFacts(
    request: BuilderExtractRequest,
  ): Promise<BuilderExtractResponse> {
    return this.makeRequest<BuilderExtractResponse, BuilderExtractRequest>(
      ENDPOINTS.BUILDER_EXTRACT,
      request,
      true,
      'post',
      undefined,
      false,
      BUILDER_LIMITS.extractMs,
      true,
    );
  }

  /**
   * UX2: a template's setup questions answered from what was read, each with the facts it came
   * from. redactBody=true: the facts are a business's own text and can carry names and phones.
   */
  async setupAnswers(
    request: BuilderSetupAnswersRequest,
  ): Promise<BuilderSetupAnswersResponse> {
    return this.makeRequest<
      BuilderSetupAnswersResponse,
      BuilderSetupAnswersRequest
    >(
      ENDPOINTS.BUILDER_SETUP_ANSWERS,
      request,
      true,
      'post',
      undefined,
      false,
      BUILDER_LIMITS.extractMs,
      true,
    );
  }

  /** UX2 (P5): an owner's answer turned into list entries (nothing saved). */
  async builderRows(request: BuilderRowsRequest): Promise<BuilderRowsResponse> {
    return this.makeRequest<BuilderRowsResponse, BuilderRowsRequest>(
      ENDPOINTS.BUILDER_ROWS,
      request,
      true,
      'post',
      undefined,
      false,
      BUILDER_LIMITS.extractMs,
      true,
    );
  }

  /** An ally-ai SSE endpoint: live events to `onEvent`, resolving with `final`. */
  private async streamSse<R, E>(
    endpoint: string,
    request: unknown,
    {
      deadlineMs,
      silenceMs,
      what,
    }: { deadlineMs: number; silenceMs?: number; what: string },
    onEvent: (event: E) => void,
    signal?: AbortSignal,
  ): Promise<R> {
    const deadline = AbortSignal.timeout(deadlineMs);
    // Silence (chunk H1): no event for `silenceMs` ends the stream; every event resets it.
    const quiet = new AbortController();
    let silence: NodeJS.Timeout | undefined;
    const heard = (): void => {
      if (!silenceMs) return;
      clearTimeout(silence);
      silence = setTimeout(() => quiet.abort(), silenceMs);
      silence.unref?.();
    };
    heard();
    const startedAt = Date.now();
    try {
      const response = await axios({
        method: 'post',
        url: `${this.config.ai.apiUrl}/${endpoint}`,
        headers: {
          'Content-Type': 'application/json',
          Accept: 'text/event-stream',
          'x-api-key': this.config.ai.outboundApiKey,
          // CR1: who this run's model calls are for (absent outside a usage context).
          ...usageHeaders(endpoint),
          // MESH1: how ally-ai routes them (absent while the router is off).
          ...(await this.routeHeaders()),
        },
        data: request,
        responseType: 'stream',
        signal: AbortSignal.any(
          [signal, deadline, quiet.signal].filter((one): one is AbortSignal =>
            Boolean(one),
          ),
        ),
      });
      const parser = new SseParser();
      for await (const chunk of response.data as AsyncIterable<Buffer>) {
        for (const message of parser.push(chunk.toString('utf8'))) {
          heard();
          const data = JSON.parse(message.data);
          if (message.event === 'final') {
            this.logger.info(
              `AI stream DONE | endpoint=${endpoint} | elapsedMs=${Date.now() - startedAt}`,
            );
            return data as R;
          }
          if (message.event === 'error') {
            const code = String(data?.code ?? 'internal');
            throw code === 'timeout'
              ? new AiUpstreamError(
                  `The ${what} timed out`,
                  ErrorCode.AI_SERVICE_TIMEOUT,
                  504,
                )
              : code === 'own_key_refused'
                ? // MESH2: the builder's own key was refused (the engine reads the 402).
                  new AiUpstreamError(
                    `The ${what} stopped: the builder's own key was refused`,
                    ErrorCode.AI_REQUEST_REJECTED,
                    402,
                  )
                : new AiUpstreamError(
                    `The ${what} failed (${code})`,
                    ErrorCode.AI_SERVICE_UNAVAILABLE,
                    502,
                  );
          }
          onEvent({ event: message.event, data } as E);
        }
      }
      throw new AiUpstreamError(
        `The ${what.split(' ')[0]} stream ended without a final event`,
        ErrorCode.AI_SERVICE_UNAVAILABLE,
        502,
      );
    } catch (error) {
      const failure =
        quiet.signal.aborted &&
        !deadline.aborted &&
        !(error instanceof AiUpstreamError)
          ? new AiUpstreamError(
              `The ${what.split(' ')[0]} stream went silent`,
              ErrorCode.AI_SERVICE_TIMEOUT,
            )
          : deadline.aborted && !(error instanceof AiUpstreamError)
            ? new AiUpstreamError(
                `The ${what.split(' ')[0]} stream timed out`,
                ErrorCode.AI_SERVICE_TIMEOUT,
              )
            : classifyAiFailure(error);
      this.logger.warn(
        `AI stream FAILED | endpoint=${endpoint} | elapsedMs=${Date.now() - startedAt} | ` +
          `code=${failure.errorCode} | status=${failure.upstreamStatus ?? '-'}`,
      );
      throw failure;
    } finally {
      clearTimeout(silence);
    }
  }

  /**
   * `answerKnowledgeQuestion` inside whatever is LEFT of its 40s budget — the v1 fallback after a
   * failed `/agent/run`.
   *
   * The budget is the SQS visibility window's (see `answerKnowledgeQuestion`), and the failed v2
   * attempt already spent part of it. So each attempt's timeout is capped at the time remaining,
   * and the retry follows `RetryWithinBudget`'s rule (only when elapsed + delay + the last
   * attempt's duration still fits). The usual failure — `/agent/run` 404ing because the runtime
   * is off — costs milliseconds, which leaves v1 nearly the whole budget.
   */
  async answerKnowledgeQuestionWithin(
    request: KnowledgeAnswerRequest,
    budgetMs: number,
  ): Promise<KnowledgeAnswerResponse> {
    const {
      attempts,
      delayMs,
      attemptMs: maxAttemptMs,
    } = KNOWLEDGE_ANSWER_LIMITS;
    const startedAt = Date.now();
    for (let attempt = 1; ; attempt++) {
      const remainingMs = budgetMs - (Date.now() - startedAt);
      const attemptStartedAt = Date.now();
      try {
        return await this.postKnowledge<
          KnowledgeAnswerResponse,
          KnowledgeAnswerRequest
        >(ENDPOINTS.KNOWLEDGE_AGENT_ANSWER, request, {
          timeoutMs: Math.max(1, Math.min(maxAttemptMs, remainingMs)),
        });
      } catch (error) {
        const attemptMs = Date.now() - attemptStartedAt;
        const elapsedMs = Date.now() - startedAt;
        if (
          attempt >= attempts ||
          !isRetryableAiFailure(error) ||
          elapsedMs + delayMs + attemptMs > budgetMs
        ) {
          throw error;
        }
        this.logger.warn(
          `answerKnowledgeQuestionWithin: retrying after a ${attemptMs}ms failure; ` +
            `elapsed ${elapsedMs}ms of ${budgetMs}ms budget`,
        );
        await new Promise((res) => setTimeout(res, delayMs));
      }
    }
  }

  /** Backfill/reindex batches. 60s because a batch embeds up to 64 items in one call. */
  async bulkUpsertRoadmapOpportunities(
    request: RoadmapOpportunityBulkUpsertRequest,
  ) {
    return this.makeRequest<
      RoadmapOpportunityBulkUpsertResponse,
      RoadmapOpportunityBulkUpsertRequest
    >(
      ENDPOINTS.ROADMAP_OPPORTUNITY_BULK_UPSERT,
      request,
      true,
      'post',
      undefined,
      false,
      60_000,
    );
  }

  /**
   * One page of ids in the vector index, for reconciliation. 20s — a whole page is one cheap
   * ids-only read, but a large `limit` over a cold collection is slower than a keyed lookup.
   *
   * This is the ONLY call here that can surface an opportunity ally-be has forgotten about; every
   * other one is keyed by an id we already hold. Without it, a vector whose row was hard-deleted
   * is undetectable.
   */
  async listRoadmapOpportunityIds(limit = 200, after?: string) {
    const query = new URLSearchParams({ limit: String(limit) });
    if (after) query.set('after', after);

    return this.makeRequest<RoadmapOpportunityIdsResponse, undefined>(
      `${ENDPOINTS.ROADMAP_OPPORTUNITY_IDS}?${query.toString()}`,
      undefined,
      true,
      'get',
      undefined,
      false,
      20_000,
    );
  }

  async updateReferenceDocument(
    id: string,
    document: UpdateReferenceDocumentRequest,
  ) {
    const request = {
      ...document,
    };
    const response = await this.makeRequest<
      UpdateReferenceDocumentResponse,
      UpdateReferenceDocumentRequest
    >(`${ENDPOINTS.UPDATE_REFERENCE_DOCUMENT}/${id}`, request, true, 'put');
    return response;
  }

  async getReferenceDocument(id: string) {
    const request: GetReferenceDocumentRequest = {
      document_id: id,
    };
    const response = await this.makeRequest<
      GetReferenceDocumentResponse,
      GetReferenceDocumentRequest
    >(`${ENDPOINTS.GET_REFERENCE_DOCUMENT}/${id}`, request, true, 'get');
    return response;
  }

  async deleteReferenceDocument(id: string) {
    const request: DeleteReferenceDocumentRequest = {
      document_id: id,
    };
    const response = await this.makeRequest<
      DeleteReferenceDocumentResponse,
      DeleteReferenceDocumentRequest
    >(`${ENDPOINTS.DELETE_REFERENCE_DOCUMENT}/${id}`, request, true, 'delete');
    return response;
  }

  @RetryOnFail(3, 1000)
  async transcribeAudioAndSummarize(request: TranscribeAudioRequest) {
    const prompts = await this.getPromptOverrides();
    const enrichedRequest = {
      ...request,
      prompts,
    };
    const response = await this.makeRequest<
      TranscribeAudioResponse,
      TranscribeAudioRequest
    >(ENDPOINTS.TRANSCRIBE_AND_SUMMARIZE, enrichedRequest);
    return response;
  }

  /**
   * Starts a run in ai-learn, which answers 202 at once and does the work in
   * the background. Any 2xx is success and its body is ignored — including
   * ai-learn's answer to a report_id it is already running.
   *
   * That case is real: a retry here resends the same report_id, and when an
   * earlier attempt reached ai-learn but its response was lost (reset,
   * timeout), the retry is a second request for a run already in progress.
   * ai-learn dedupes on report_id; a non-2xx answer to a duplicate would be
   * retried and then fail the report (and cancel the live run), so a
   * duplicate must stay a 2xx.
   */
  @RetryOnFail(3, 1000)
  async triggerScenarioReportGenerate(
    request: ScenarioReportGenerateRequest,
  ): Promise<void> {
    await this.makeRequest<unknown, ScenarioReportGenerateRequest>(
      ENDPOINTS.SCENARIO_REPORT_GENERATE,
      request,
      true,
      'post',
      undefined,
      true,
    );
  }

  /**
   * Signal an in-flight scenario report to cancel.
   *
   * Called immediately after the DB is flipped to CANCELLED so the
   * ai-learn worker stops the N-turn loop and skips the evaluator —
   * without this, a cancelled report still consumed 3+ minutes of LLM
   * compute (turn loop + 60s evaluator) and the user's "cancel" did
   * nothing visible. ai-learn answers 202 whether or not it found an
   * active service for the id, so a stale cancel after the run already
   * finished is harmless.
   *
   * No retry decorator: best-effort. If this fails, the user's cancel
   * is still durably recorded in our DB; ai-learn will eventually
   * finish naturally and its final webhook will be ignored by ally-be's
   * status-update guard.
   *
   * Also sent when ally-be gives up on a report itself (30-minute expiry,
   * failed trigger), including from the timeout cron, so it carries an
   * explicit 10s timeout: ai-learn only flips a flag, and the 5-minute
   * makeRequest default would hold the user's cancel request, or the cron
   * tick, hostage to an unhealthy ai-learn.
   */
  async triggerScenarioReportCancel(reportId: string): Promise<void> {
    try {
      await this.makeRequest<unknown, Record<string, never>>(
        `${ENDPOINTS.SCENARIO_REPORT_CANCEL}/${reportId}`,
        {},
        false,
        'post',
        undefined,
        true,
        10_000,
      );
    } catch {
      // Don't escalate — the user already sees CANCELLED in the UI.
      // The underlying error is already logged inside makeRequest's catch.
      this.logger.warn(
        `Cancel propagation to ai-learn failed for report ${reportId}; ` +
          `ai-learn worker will finish naturally and its final webhook will be ` +
          `ignored by the status guard.`,
      );
    }
  }

  /**
   * Trigger the goal-based actor evaluation of a REAL session in ai-learn.
   * Best-effort (no retry, never throws): the evaluation is an enhancement, so
   * a failure here must never break the session-end flow. ai-learn answers 202
   * and webhooks the per-goal scores back via the evaluation webhook.
   */
  async triggerActorGoalEvaluation(
    request: ActorGoalEvaluationRequest,
  ): Promise<void> {
    try {
      await this.makeRequest<unknown, ActorGoalEvaluationRequest>(
        ENDPOINTS.ACTOR_GOAL_EVALUATION,
        request,
        false,
        'post',
        undefined,
        true,
      );
    } catch {
      // Already logged inside makeRequest; swallow so session-end is unaffected.
      this.logger.warn(
        `Actor goal-evaluation trigger failed for session ` +
          `${request.scenario_session_id}; it will simply remain un-evaluated.`,
      );
    }
  }

  /**
   * A POST to one of ally-ai's knowledge endpoints: throws on failure (the caller decides what a
   * failure means) and logs the body's size only, never the person's message.
   * `alertOnFailure: false` where the caller raises its own, throttled alert.
   */
  private postKnowledge<R, T>(
    endpoint: string,
    body: T,
    {
      timeoutMs,
      alertOnFailure = true,
      signal,
    }: { timeoutMs: number; alertOnFailure?: boolean; signal?: AbortSignal },
  ): Promise<R> {
    return this.makeRequest<R, T>(
      endpoint,
      body,
      true,
      'post',
      undefined,
      false,
      timeoutMs,
      true,
      alertOnFailure,
      signal,
    );
  }

  private async makeRequest<R, T>(
    endpoint: string,
    data: T,
    throwError = false,
    method: 'get' | 'post' | 'put' | 'delete' = 'post',
    headers?: Record<string, string>,
    isLearnService = false,
    // Endpoints on a user-facing request path (e.g. tag positivity during a
    // scribe save) must pass something far below the 5-minute default, so an
    // unhealthy AI service degrades the feature instead of hanging the save.
    timeoutMs?: number,
    // Suppress the debug body log for payloads that carry PII/PHI.
    //
    // The `AI Request BODY` line below serialises the whole request at debug level. For most
    // endpoints that is a useful trace; for the WhatsApp knowledge agent the payload is a mental
    // healthcare worker's question, and a LOG_LEVEL=debug deploy would write it to CloudWatch
    // outside the designated audit logger. Callers on those paths pass redactBody=true, which
    // logs the size only. Opt-IN rather than opt-out so existing endpoints keep their traces.
    redactBody = false,
    // Whether a failure also goes to Slack ('AI Request Error'). Every existing caller keeps it.
    // Off only where the caller raises its own, throttled alert — otherwise a dependency that is
    // down by design (the Agents v2 runtime switched off) pages once per message.
    alertOnFailure = true,
    // Cancels the request (Q3-fast Part 1: a crisis reply that no longer waits for the run).
    signal?: AbortSignal,
    // Another base URL for the service (the Lab's builder service, run apart).
    baseUrl?: string,
  ): Promise<R> {
    const requestTimeout = timeoutMs ?? this.maxTimeout;
    const execId = uuidv4();
    let timeoutId: NodeJS.Timeout | undefined;
    const startTime = new Date().toISOString();
    const startMs = Date.now();
    const dataSize = (() => {
      try {
        return Buffer.byteLength(JSON.stringify(data), 'utf8');
      } catch {
        return -1;
      }
    })();
    try {
      const apiUrl =
        baseUrl ??
        (isLearnService ? this.config.ai.learnApiUrl : this.config.ai.apiUrl);
      const url = `${apiUrl}/${endpoint}`;
      this.logger.info(
        `AI Request START | execId=${execId} | endpoint=${endpoint} | url=${url} | ` +
          `method=${method} | isLearnService=${isLearnService} | ` +
          `dataSize=${dataSize}B | timeout=${requestTimeout}ms | startTime=${startTime}`,
      );
      if (redactBody) {
        this.logger.debug(
          `AI Request BODY | execId=${execId} | endpoint=${endpoint} | ` +
            `data=[redacted ${dataSize}B — this endpoint carries PII/PHI]`,
        );
      } else {
        this.logger.debug(
          `AI Request BODY | execId=${execId} | endpoint=${endpoint} | ` +
            `data=${JSON.stringify(data)}`,
        );
      }
      // set timeout for alert threshold
      timeoutId = setTimeout(() => {
        this.logger.warn(
          `AI Request SLOW | execId=${execId} | endpoint=${endpoint} | ` +
            `elapsedMs=${Date.now() - startMs} | thresholdMs=${this.alertThresholdTimeout}`,
        );
        this.eventEmitter.emit('exception', {
          statusCode: 500,
          timestamp: new Date().toISOString(),
          path: endpoint,
          message: `${execId} | Request Exceeded Time Limit | startTime: ${startTime}`,
          type: 'AI Request Time Exceeded',
        } as NotificationErrorType);
      }, this.alertThresholdTimeout);
      const response = await axios({
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': isLearnService
            ? this.config.ai.learnOutboundApiKey
            : this.config.ai.outboundApiKey,
          // CR1: who these model calls are for (absent outside a usage context).
          ...(isLearnService ? {} : usageHeaders(endpoint)),
          // MESH1: how ally-ai routes them (absent while the router is off).
          ...(isLearnService ? {} : await this.routeHeaders()),
          ...(headers || {}),
        },
        timeout: requestTimeout,
        url,
        method,
        data,
        ...(signal ? { signal } : {}),
      });
      const elapsedMs = Date.now() - startMs;
      const upstreamTraceId =
        response.headers?.['x-trace-id'] ?? response.headers?.['X-Trace-ID'];
      this.logger.info(
        `AI Request OK | execId=${execId} | endpoint=${endpoint} | ` +
          `status=${response.status} | elapsedMs=${elapsedMs} | ` +
          `upstreamTraceId=${upstreamTraceId ?? 'none'}`,
      );
      // A redacted request's response is just as sensitive (a classifier's
      // verbatim signal, a summary of the conversation): size only.
      this.logger.debug(
        `AI Response BODY | execId=${execId} | endpoint=${endpoint} | ` +
          (redactBody
            ? `data=[redacted — this endpoint carries PII/PHI]`
            : `data=${JSON.stringify(response.data)}`),
      );
      return response.data;
    } catch (error) {
      const axiosErr = error as AxiosError;
      const elapsedMs = Date.now() - startMs;
      const upstreamStatus = axiosErr.response?.status;
      const upstreamBody = axiosErr.response?.data;
      const upstreamBodyStr =
        typeof upstreamBody === 'string'
          ? upstreamBody
          : JSON.stringify(upstreamBody);
      // An upstream validation error (FastAPI 422) echoes the offending input,
      // so for a redacted request its body and detail are redacted too.
      const upstreamDetail = redactBody
        ? '[redacted]'
        : (upstreamBody as { detail?: unknown } | undefined)?.detail;
      const upstreamTraceId =
        axiosErr.response?.headers?.['x-trace-id'] ??
        axiosErr.response?.headers?.['X-Trace-ID'];
      // Network-level diagnostics: ECONNREFUSED / ECONNRESET / ETIMEDOUT etc.
      const errCode = (error as NodeJS.ErrnoException).code;
      const errno = (error as NodeJS.ErrnoException).errno;
      const syscall = (error as NodeJS.ErrnoException).syscall;
      const address = (error as { address?: string }).address;
      const port = (error as { port?: number }).port;
      const failureCategory = upstreamStatus
        ? `upstream_${upstreamStatus}`
        : errCode
          ? `network_${errCode}`
          : 'unknown';
      const requestDataForLog = redactBody
        ? `[redacted ${dataSize}B — this endpoint carries PII/PHI]`
        : JSON.stringify(data);
      this.logger.error(
        `AI Request FAIL | execId=${execId} | endpoint=${endpoint} | ` +
          `category=${failureCategory} | elapsedMs=${elapsedMs} | ` +
          `errMsg=${error.message} | errCode=${errCode} | errno=${errno} | ` +
          `syscall=${syscall} | address=${address} | port=${port} | ` +
          `upstreamStatus=${upstreamStatus} | ` +
          `upstreamTraceId=${upstreamTraceId ?? 'none'} | ` +
          `upstreamDetail=${JSON.stringify(upstreamDetail)} | ` +
          `upstreamBody=${redactBody ? '[redacted]' : upstreamBodyStr} | ` +
          `dataSize=${dataSize}B | requestData=${requestDataForLog}`,
        error.stack,
      );
      if (alertOnFailure) {
        this.eventEmitter.emit('exception', {
          statusCode: 500,
          timestamp: new Date().toISOString(),
          path: endpoint,
          message:
            `${execId} | startTime: ${startTime} | elapsedMs=${elapsedMs} | ` +
            `category=${failureCategory} | ${error.message} | ` +
            `errCode=${errCode} | upstreamStatus=${upstreamStatus} | ` +
            `upstreamTraceId=${upstreamTraceId ?? 'none'} | ` +
            `upstreamDetail=${JSON.stringify(upstreamDetail)}`,
          type: 'AI Request Error',
        } as NotificationErrorType);
      }
      if (throwError) {
        // Classified rather than flattened. `AiUpstreamError.message` is still
        // the raw axios message, so existing callers that log `error.message`
        // are unaffected; what is new is that `errorCode`/`upstreamStatus`
        // survive, which is what lets a caller tell a transient outage from a
        // request ally-ai will never accept.
        throw classifyAiFailure(error);
      }
      return {} as R;
    } finally {
      if (timeoutId !== undefined) {
        clearTimeout(timeoutId);
      }
    }
  }

  async enhance(summary: string) {
    const prompts = await this.getPromptOverrides();
    const request: EnhanceTextRequest = {
      content: summary,
      prompts,
    };
    // The counsellor is sitting on the Enhance button waiting for this, so it
    // must fail loudly and quickly. It used to swallow every failure
    // (`throwError` defaulting to false returns `{}` with a 200), which made a
    // dead AI service look like a wand that simply does nothing — invisible to
    // the counsellor AND to us. 45s is well under the 5-minute default but
    // still leaves room for a long narrative field on a slower model.
    let response: EnhanceTextResponse;
    try {
      response = await this.makeRequest<
        EnhanceTextResponse,
        EnhanceTextRequest
      >(ENDPOINTS.ENHANCE, request, true, 'post', undefined, false, 45_000);
    } catch (error) {
      // makeRequest has already logged the failure in full detail. Routed
      // through the shared classifier so the counsellor's client can tell "try
      // again in a moment" (503/504/429) from "this text will never be
      // accepted" (400) — previously every one of them was a flat 503.
      throw aiFailureToHttpException(error, 'content enhancement');
    }
    // A 200 with no content is the same dead end as an error: never hand the
    // caller an empty enhancement it would silently write over the field.
    if (!response?.enhanced_content) {
      this.logger.error(
        `AI Request enhance returned no enhanced_content | ` +
          `response=${JSON.stringify(response)}`,
      );
      throw new ServiceUnavailableException({
        message: FAILURE_MESSAGES.AI_UNAVAILABLE,
        error: 'AI content enhancement failed',
        statusCode: HttpStatus.SERVICE_UNAVAILABLE,
        errorCode: ErrorCode.AI_SERVICE_UNAVAILABLE,
      });
    }
    return response;
  }

  /**
   * The live text and settings of ally-ai's prompts, from the Skills Store, in
   * the shape ally-ai reads (`prompts` on every request). ally-ai runs its own
   * file only for a prompt missing here, and its files are minimal bases, so
   * every request to ally-ai must carry this map.
   *
   * `codes` limits it to those prompts (a queue message has a size cap);
   * without it, every `ally_ai_*` prompt is included.
   *
   * A failed store read is retried, then answered from the last rows read
   * successfully (`PromptSharedService.getPromptsForRuntime`). With nothing
   * cached for the request it is THROWN, never answered with an empty map: an
   * empty map would silently run the minimal defaults. Callers already handle
   * a failed ally-ai call, which this becomes.
   */
  async getPromptOverrides(codes?: readonly string[]): Promise<
    Record<
      string,
      {
        prompt: string;
        availableVariables?: (
          | string
          | { name: string; label?: string; required?: boolean }
        )[];
        provider?: string;
        model?: string;
        temperature?: number;
      }
    >
  > {
    let prompts: Awaited<
      ReturnType<PromptSharedService['getPromptsForRuntime']>
    >;
    try {
      prompts = await this.promptSharedService.getPromptsForRuntime(
        codes?.length
          ? { promptCode: [...codes] }
          : { promptCodePrefix: ALLY_AI_PROMPT_PREFIX },
      );
    } catch (error) {
      throw new Error(`${error?.message}; ally-ai was not called`);
    }
    {
      const overrides: Record<
        string,
        {
          prompt: string;
          availableVariables?: (
            | string
            | { name: string; label?: string; required?: boolean }
          )[];
          provider?: string;
          model?: string;
          temperature?: number;
          version?: number | null;
          contentHash?: string;
        }
      > = {};
      for (const p of prompts) {
        // Skip if it actually belongs to ally-ai-learn
        if (p.promptCode.startsWith(ALLY_AI_LEARN_PROMPT_PREFIX)) {
          continue;
        }

        // Strip prefix 'ally_ai_'
        const rawCode = p.promptCode.slice(ALLY_AI_PROMPT_PREFIX.length);
        /**
         * Replace underscores with slashes to match ally-ai's folder structure.
         * Example: 'summary_summary' -> 'summary/summary'
         * Example: 'user_identify_user' -> 'user/identify_user'
         * We use a global replace with /_/g to handle nested structures if any.
         */
        const mappedKey = rawCode.replace(/_/g, '/');
        const entry = {
          prompt: p.prompt,
          availableVariables: p.availableVariables || [],
          // Which Skills Store version this is, for ally-ai's [PROMPT_SOURCE]
          // log and anything it records about what ran (same as ai-learn's).
          version: p.version ?? null,
          ...(p.contentHash ? { contentHash: p.contentHash } : {}),
          // Prompt-level LLM overrides (honored by ally-ai's text-gen / drift
          // judge). Omitted when unset so the runtime keeps its defaults.
          ...(p.provider ? { provider: p.provider } : {}),
          ...(p.model ? { model: p.model } : {}),
          ...(p.temperature != null ? { temperature: p.temperature } : {}),
        };
        // ally-ai looks prompts up by their full code (`ally_ai_<dir>_<file>`).
        // The slash-mapped key is kept for older ally-ai builds during a
        // rolling deploy. Every prompt's live text is sent: the Skills Store is
        // the source of truth.
        overrides[mappedKey] = entry;
        overrides[p.promptCode] = entry;
      }
      return overrides;
    }
  }

  /**
   * Fire-and-forget: tell ally-ai-learn to start an AI simulated learner for a
   * V2V test session.  The tester bot joins the LiveKit room as a participant
   * and plays the user/learner role using a cheap LLM + TTS.
   */
  async startV2VTester(params: {
    roomName: string;
    testerToken: string;
    maxExchanges: number;
    language: string;
    scenarioTitle: string;
    scenarioContext: string;
    scenarioSessionId: string;
    counselorId: number;
  }): Promise<void> {
    await this.makeRequest<void, typeof params>(
      'api/v1/v2v-tester/start',
      params,
      true,
      'post',
      undefined,
      true, // isLearnService — routes to ally-ai-learn
    );
  }

  /**
   * The roleplays the admin Roleplay Lab can play (ally-ai-learn's registry),
   * each with its focus skills and its test cases' latest results.
   */
  async listRoleplayLabRoleplays(): Promise<RoleplayLabCatalog> {
    return this.makeRequest<RoleplayLabCatalog, undefined>(
      'api/v1/roleplay-lab/roleplays',
      undefined,
      true,
      'get',
      undefined,
      true, // isLearnService — routes to ally-ai-learn
      15_000,
    );
  }

  /**
   * The Lab's Build tab: ally-ai-learn holds the builds and their agents, and
   * answers 404 while its builder is switched off. No Slack alert: a builder
   * switched off is down by design.
   */
  async roleplayLabBuilds<R>(
    path: string,
    method: 'get' | 'post' = 'get',
    data?: Record<string, unknown>,
    timeoutMs = 120_000, // a new build makes a worktree and starts its agent
  ): Promise<R> {
    return this.makeRequest<R, Record<string, unknown> | undefined>(
      `api/v1/roleplay-lab/builds${path}`,
      data,
      true,
      method,
      undefined,
      true, // isLearnService — ally-ai-learn's key
      timeoutMs,
      false,
      false,
      undefined,
      this.config.ai.roleplayLabBuilderUrl, // its own service, when set
    );
  }

  /** One whole call per practice player from a Lab roleplay's release scorecard. */
  async getRoleplayLabPracticeCalls(
    roleplayId: string,
  ): Promise<RoleplayLabPracticeCalls> {
    return this.makeRequest<RoleplayLabPracticeCalls, undefined>(
      `api/v1/roleplay-lab/roleplays/${encodeURIComponent(roleplayId)}/practice-calls`,
      undefined,
      true,
      'get',
      undefined,
      true, // isLearnService — routes to ally-ai-learn
      15_000,
    );
  }

  /** A Lab roleplay as plain data, for turning a released copy into a normal roleplay. */
  async getRoleplayLabHandover(
    roleplayId: string,
  ): Promise<RoleplayLabHandover> {
    return this.makeRequest<RoleplayLabHandover, undefined>(
      `api/v1/roleplay-lab/roleplays/${encodeURIComponent(roleplayId)}/handover`,
      undefined,
      true,
      'get',
      undefined,
      true, // isLearnService — routes to ally-ai-learn
      15_000,
    );
  }

  /** The shared ingredients Lab roleplays are built from (ally-ai-learn's catalog). */
  async listRoleplayLabIngredients(): Promise<RoleplayLabIngredientCatalog> {
    return this.makeRequest<RoleplayLabIngredientCatalog, undefined>(
      'api/v1/roleplay-lab/ingredients',
      undefined,
      true,
      'get',
      undefined,
      true, // isLearnService — routes to ally-ai-learn
      15_000,
    );
  }

  /**
   * A Lab roleplay's portrait from its package in ally-ai-learn (image bytes),
   * or null when it has none (the worker answers 404). Binary, so not through
   * makeRequest, which reads and logs JSON. Other failures throw, classified.
   */
  async getRoleplayLabPortrait(
    roleplayId: string,
    maxBytes: number,
  ): Promise<{ bytes: Buffer; contentType: string } | null> {
    const endpoint = `api/v1/roleplay-lab/roleplays/${encodeURIComponent(roleplayId)}/portrait`;
    try {
      const response = await axios({
        method: 'get',
        url: `${this.config.ai.learnApiUrl}/${endpoint}`,
        headers: { 'x-api-key': this.config.ai.learnOutboundApiKey },
        responseType: 'arraybuffer',
        timeout: 10_000,
        maxContentLength: maxBytes,
      });
      const type = String(response.headers?.['content-type'] ?? '');
      return {
        bytes: Buffer.from(response.data as ArrayBuffer),
        contentType: type.startsWith('image/') ? type : 'image/webp',
      };
    } catch (error) {
      if ((error as AxiosError).response?.status === 404) return null;
      const failure = classifyAiFailure(error);
      this.logger.warn(
        `AI Request FAIL | endpoint=${endpoint} | code=${failure.errorCode} | ` +
          `status=${failure.upstreamStatus ?? '-'}`,
      );
      throw failure;
    }
  }

  /**
   * The Roleplay Lab's revision journals and lessons as the deployed worker
   * reads them from its files: what the one-time wisdom import copies into
   * ally-be's private store (the private repo's roleplay-lab/docs/roleplay-lab-wisdom.md).
   */
  async exportRoleplayLabWisdom(): Promise<RoleplayLabWisdomExport> {
    return this.makeRequest<RoleplayLabWisdomExport, undefined>(
      'api/v1/roleplay-lab/wisdom',
      undefined,
      true,
      'get',
      undefined,
      true, // isLearnService — routes to ally-ai-learn
      30_000,
    );
  }
}

/** What the worker's wisdom export holds (ally-ai-learn app/core/roleplay_lab/wisdom/export.py). */
export interface RoleplayLabWisdomExport {
  revisions: Array<{
    ref: string;
    target: string;
    version: string | null;
    status: string;
    fields: Record<string, string>;
  }>;
  lessons: Array<{
    target: string;
    /** 1 for the first lesson in its doc, and so on: the import's ref is `<target>-L<index>`. */
    index: number;
    title: string;
    fields: Record<string, string>;
  }>;
}

/** WA-A: what ally-ai's voice-note route answers. */
export interface VoiceNoteTranscript {
  status: 'ok' | 'too_long' | 'failed';
  transcript: string;
  language?: string | null;
  duration_sec?: number | null;
  provider?: string | null;
}
