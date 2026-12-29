import { Column, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

/** How a call ended for the person, filled as it happens. */
export enum ModelCallOutcome {
  ANSWERED = 'answered',
  /** "I don't know": the bot declined. */
  DECLINED = 'declined',
}

export enum ModelCallThumbs {
  UP = 'up',
  DOWN = 'down',
}

/**
 * MESH1: the call log. One row per Good Bots model call, direct or routed: what
 * was used and what happened.
 *
 * NEVER any prompt text, reply text or key. Ids only. `model-call.service.spec`
 * seeds a phrase into a call and searches every column for it.
 *
 * Kept 13 months (`model-call-log-retention`, daily). This is the start of the
 * model-for-each-job map: job × model × provider × privacy × language × outcome.
 */
@Entity('model_calls')
@Index('idx_model_calls_occurred_at', ['occurredAt'])
@Index('idx_model_calls_chatbot_occurred', ['chatbotId', 'occurredAt'])
@Index('idx_model_calls_job_occurred', ['job', 'occurredAt'])
@Index('idx_model_calls_run', ['runId'])
@Index(
  'idx_model_calls_chatbot_part_occurred',
  ['chatbotId', 'part', 'occurredAt'],
  {
    where: '"part" IS NOT NULL',
  },
)
@Index('idx_model_calls_bench_run', ['benchRunId'], {
  where: '"bench_run_id" IS NOT NULL',
})
export class ModelCall {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'occurred_at', type: 'timestamptz', default: () => 'now()' })
  occurredAt!: Date;

  /** The bot's publisher (its creator), as the Costs page counts accounts. */
  @Column({ name: 'account_id', type: 'int', nullable: true })
  accountId?: number | null;

  @Column({ name: 'chatbot_id', type: 'uuid', nullable: true })
  chatbotId?: string | null;

  @Column({ name: 'conversation_id', type: 'uuid', nullable: true })
  conversationId?: string | null;

  @Column({ name: 'run_id', type: 'varchar', length: 80, nullable: true })
  runId?: string | null;

  /** The bot's reply message this call produced or served, when known. */
  @Column({ name: 'message_id', type: 'uuid', nullable: true })
  messageId?: string | null;

  /** AI task registry row id. */
  @Column({ type: 'varchar', length: 80 })
  job!: string;

  /** completion | embedding | transcription */
  @Column({ type: 'varchar', length: 16, default: 'completion' })
  kind!: string;

  @Column({
    name: 'model_requested',
    type: 'varchar',
    length: 120,
    nullable: true,
  })
  modelRequested?: string | null;

  @Column({
    name: 'model_served',
    type: 'varchar',
    length: 120,
    nullable: true,
  })
  modelServed?: string | null;

  /** Who served it: openai, anthropic, gemini, or the provider OpenRouter picked (e.g. Azure). */
  @Column({
    name: 'provider_served',
    type: 'varchar',
    length: 60,
    nullable: true,
  })
  providerServed?: string | null;

  /** openrouter | direct | emergency_direct | crisis_direct_fallback */
  @Column({ type: 'varchar', length: 32 })
  route!: string;

  /** strict | standard | open */
  @Column({
    name: 'privacy_level',
    type: 'varchar',
    length: 16,
    nullable: true,
  })
  privacyLevel?: string | null;

  @Column({ name: 'own_model', type: 'boolean', default: false })
  ownModel!: boolean;

  /** A builder's own model the emergency switch replaced (no direct vendor); the builder is told. */
  @Column({
    name: 'own_model_overridden',
    type: 'varchar',
    length: 120,
    nullable: true,
  })
  ownModelOverridden?: string | null;

  @Column({ name: 'input_tokens', type: 'int', default: 0 })
  inputTokens!: number;

  @Column({ name: 'output_tokens', type: 'int', default: 0 })
  outputTokens!: number;

  @Column({ name: 'cached_tokens', type: 'int', nullable: true })
  cachedTokens?: number | null;

  @Column({ name: 'reasoning_tokens', type: 'int', nullable: true })
  reasoningTokens?: number | null;

  @Column({ name: 'audio_ms', type: 'int', nullable: true })
  audioMs?: number | null;

  /**
   * USD × 1,000,000, to a thousandth of a micro (FX21 TA-29: a short embedding costs a fraction of
   * a micro, which a whole number rounded to 0), as `usage_events.costMicros`.
   */
  @Column({
    name: 'cost_micros',
    type: 'numeric',
    precision: 20,
    scale: 3,
    nullable: true,
  })
  costMicros?: string | null;

  /** openrouter (its own `usage.cost`) | price_table (our list) */
  @Column({ name: 'cost_source', type: 'varchar', length: 16, nullable: true })
  costSource?: string | null;

  @Column({ name: 'latency_ms', type: 'int', nullable: true })
  latencyMs?: number | null;

  @Column({ type: 'boolean', default: true })
  ok!: boolean;

  /** A short code, never a message: timeout, 503_no_provider, 429, 5xx, invalid_output… */
  @Column({ name: 'error_code', type: 'varchar', length: 40, nullable: true })
  errorCode?: string | null;

  @Column({ name: 'fallback_used', type: 'boolean', default: false })
  fallbackUsed!: boolean;

  @Column({ name: 'router_version', type: 'varchar', length: 20 })
  routerVersion!: string;

  @Column({ name: 'bot_language', type: 'varchar', length: 16, nullable: true })
  botLanguage?: string | null;

  /** MESH5: the person's language (en, hi, hi-latn), filled hourly by the linker. Code only. */
  @Column({
    name: 'person_language',
    type: 'varchar',
    length: 16,
    nullable: true,
  })
  personLanguage?: string | null;

  @Column({
    name: 'template_type',
    type: 'varchar',
    length: 40,
    nullable: true,
  })
  templateType?: string | null;

  // ── Outcome links (filled as they happen; on the run's answering call) ────
  @Column({ type: 'varchar', length: 16, nullable: true })
  outcome?: ModelCallOutcome | null;

  @Column({ name: 'handed_over', type: 'boolean', nullable: true })
  handedOver?: boolean | null;

  @Column({ name: 'asked_again', type: 'boolean', nullable: true })
  askedAgain?: boolean | null;

  @Column({ type: 'varchar', length: 8, nullable: true })
  thumbs?: ModelCallThumbs | null;

  /** 0–1, from a checkup or the test bench. */
  @Column({ name: 'test_score', type: 'real', nullable: true })
  testScore?: number | null;

  /** 0–1, from the nightly judge. */
  @Column({ name: 'judge_score', type: 'real', nullable: true })
  judgeScore?: number | null;

  /** Reason codes, never text: e.g. ["wrong_script", "not_grounded"]. */
  @Column({ name: 'judge_reasons', type: 'jsonb', nullable: true })
  judgeReasons?: string[] | null;

  @Column({ name: 'judge_model', type: 'varchar', length: 120, nullable: true })
  judgeModel?: string | null;

  @Column({
    name: 'judge_version',
    type: 'varchar',
    length: 20,
    nullable: true,
  })
  judgeVersion?: string | null;

  @Column({ name: 'judged_at', type: 'timestamptz', nullable: true })
  judgedAt?: Date | null;

  /** The test bench run that made this call (Models & routing → Test bench); null for live. */
  @Column({ name: 'bench_run_id', type: 'uuid', nullable: true })
  benchRunId?: string | null;

  /** MESH2: whose OpenRouter key paid for a routed call: `ally` or `own` (the builder's). */
  @Column({ name: 'key_source', type: 'varchar', length: 8, nullable: true })
  keySource?: 'ally' | 'own' | null;

  /**
   * RO1 H: the recipe part the call belongs to (`knowledge`, `tables:<key>`, `memory`,
   * `settings:translation` …): the agent step's is the part that led the turn. Null for a call no
   * part owns (building jobs, crisis checks) and for rows before RO1.
   */
  @Column({ type: 'varchar', length: 90, nullable: true })
  part?: string | null;

  /**
   * SV3-35 (E-35): the channel the call served (`bot_page`, `bubble`, `whatsapp`, `owner`,
   * `other`), from the request's usage context. Null outside one, and for rows before SV3-35.
   */
  @Column({ type: 'varchar', length: 16, nullable: true })
  channel?: string | null;
}
