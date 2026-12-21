import { Injectable, Optional } from '@nestjs/common';
import { LlmUsageService } from 'src/analytics/service/llm-usage.service';
import { LlmTask } from 'src/learn/enum/llm-task.enum';
import { ModelRouterKeyService } from 'src/llm/router/model-router-key.service';
import { fenceScrub } from 'src/strategy-agent/util/strategy-fence.util';
import { HubPrivacyFence } from '../privacy/hub-privacy-fence';
import { FRONT_DOOR_LIMITS } from './front-door.constants';

/**
 * 12-18 (owner): Home's one box. A decision model (System One, TypeSafe's Jev through OpenRouter)
 * reads what a message is: a note to keep, a question for the Hub, a request for the Hub to do
 * something, or something broken. It answers with each kind's probability; code decides what
 * happens (`readKind`). It never sees anything the privacy fence has not cleaned.
 */
export const AUTO_KINDS = ['note', 'question', 'request', 'broken'] as const;
export type AutoKind = (typeof AUTO_KINDS)[number];

export interface KindReading {
  /** Each kind's probability; empty when the model did not answer. */
  probabilities: Partial<Record<AutoKind, number>>;
  /** The model version that answered, or null. */
  model: string | null;
  error: string | null;
}

export interface HubKindReader {
  read(words: string): Promise<KindReading>;
}

export const HUB_KIND_READER = Symbol('HUB_KIND_READER');

export const KIND_READER_TASK_ID = 'product-hub-composer-kind';
/** OpenRouter's alias for the current Jev; the answer names the version that ran. */
export const KIND_READER_MODEL = 'jev-latest';
const TIMEOUT_MS = 8_000;

/**
 * The question, word for word. Each label says what *happens*, so the model judges the writer's
 * intent rather than the topic: "the PDF is blank" is broken, "the PDF should show scores" is a note.
 */
export const KIND_QUESTION = {
  type: 'choice',
  instructions:
    'A member of the product team typed this into the product hub. What do they want done ' +
    'with it? Judge what the writer wants, not the topic.',
  criteria: {
    note:
      'Keep it: an observation, feedback, something a user said, or an idea or wish for the ' +
      'product, even when phrased as a question ("can we add...?"). Nobody needs to reply.',
    question:
      'They want an answer now: what exists, what was decided, what is planned or happening, ' +
      'or a fact about the product, its users or its data.',
    request:
      'They ask the hub itself to do something: find, link, close, change or summarise ideas ' +
      'or opportunities.',
    broken:
      'Something in the product is not working as it should right now: an error, a crash, a ' +
      'blank or wrong screen, data missing. A wish for new behaviour is not broken.',
  } satisfies Record<AutoKind, string>,
} as const;

/** What the box does with a reading: act on one kind, or ask the person. */
export type KindDecision =
  | { act: AutoKind; p: number }
  | {
      act: null;
      p: number | null;
      reason: 'unsure' | 'no_answer' | 'bugs_off';
    };

/**
 * Code's rule (rule 3, CONTEXT.md): act only on a clear reading. Below the bar, or when the model
 * did not answer, the person picks. A bug is filed only with "Home reports bugs" on; otherwise a
 * bug reading asks too (Report a bug is one of the choices).
 */
export const readKind = (r: KindReading, bugsOn: boolean): KindDecision => {
  const ranked = AUTO_KINDS.map((k) => [k, r.probabilities[k] ?? 0] as const)
    .filter(([, p]) => p > 0)
    .sort((a, b) => b[1] - a[1]);
  if (!ranked.length) return { act: null, p: null, reason: 'no_answer' };
  const [top, p] = ranked[0];
  if (p < FRONT_DOOR_LIMITS.AUTO_MIN_P)
    return { act: null, p, reason: 'unsure' };
  if (top === 'broken' && !bugsOn) return { act: null, p, reason: 'bugs_off' };
  return { act: top, p };
};

@Injectable()
export class DecisionHubKindReader implements HubKindReader {
  constructor(
    private readonly key: ModelRouterKeyService,
    @Optional() private readonly usage?: LlmUsageService,
    @Optional() private readonly privacy?: HubPrivacyFence,
  ) {}

  async read(words: string): Promise<KindReading> {
    const none = (error: string): KindReading => ({
      probabilities: {},
      model: null,
      error,
    });
    const apiKey = await this.key.apiKey().catch(() => undefined);
    if (!apiKey) return none('no OpenRouter key');
    const state = (
      this.privacy
        ? (await this.privacy.ready(), this.privacy.scrub(words))
        : fenceScrub(words)
    ).slice(0, FRONT_DOOR_LIMITS.CLASSIFY_INPUT_CHARS);
    let body: unknown;
    try {
      const res = await fetch(
        `${this.key.baseUrl().replace(/\/$/, '')}/systemone`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${apiKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            model: KIND_READER_MODEL,
            // Standard privacy: no provider that trains on the data.
            provider: { data_collection: 'deny' },
            state,
            questions: { kind: KIND_QUESTION },
          }),
          signal: AbortSignal.timeout(TIMEOUT_MS),
        },
      );
      if (!res.ok) return none(`OpenRouter answered ${res.status}`);
      body = await res.json();
    } catch (e) {
      return none(`request failed: ${(e as Error)?.name ?? 'error'}`);
    }
    const reading = parseKindAnswer(body);
    if (reading.model) this.record(body, reading.model);
    return reading;
  }

  private record(body: unknown, model: string) {
    const usage = (body as { usage?: Record<string, unknown> })?.usage ?? {};
    const tokensIn = Number(usage.input_tokens) || 0;
    const tokensOut = Number(usage.output_tokens) || 0;
    void this.usage
      ?.record({
        provider: 'openrouter',
        model,
        task: LlmTask.PRODUCT_HUB_COMPOSER_INTENT,
        promptTokens: tokensIn,
        completionTokens: tokensOut,
        totalTokens: tokensIn + tokensOut,
        metadata: {
          feature: 'product-hub-composer',
          aiTaskId: KIND_READER_TASK_ID,
          costUsd: Number(usage.cost) || 0,
        },
      })
      .catch(() => undefined);
  }
}

/** OpenRouter's answer → each kind's probability. Anything unreadable is no answer. */
export const parseKindAnswer = (body: unknown): KindReading => {
  const b = body as {
    model?: unknown;
    answers?: {
      kind?: { choice?: unknown; probabilities?: Record<string, unknown> };
    };
  };
  const a = b?.answers?.kind;
  const probabilities: Partial<Record<AutoKind, number>> = {};
  for (const k of AUTO_KINDS) {
    const p = a?.probabilities?.[k];
    if (typeof p === 'number' && Number.isFinite(p)) probabilities[k] = p;
  }
  // A choice with no distribution still says which kind: count it as certain.
  if (
    !Object.keys(probabilities).length &&
    AUTO_KINDS.includes(a?.choice as AutoKind)
  ) {
    probabilities[a!.choice as AutoKind] = 1;
  }
  if (!Object.keys(probabilities).length) {
    return {
      probabilities: {},
      model: null,
      error: 'the answer did not parse',
    };
  }
  return {
    probabilities,
    model: String(b.model || KIND_READER_MODEL),
    error: null,
  };
};
