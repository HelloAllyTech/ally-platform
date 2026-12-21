/**
 * [TRACE] Dev-only trace writer: every model call and every deciding step, as JSON lines.
 *
 * Off unless `LLM_TRACE_DIR` is set. Refuses to start when NODE_ENV or ENV is
 * `production`. Not for merging: it lives on the trace branch only.
 *
 * - `llm.jsonl`: one line per HTTP call to a model provider (OpenAI, OpenRouter,
 *   Anthropic, Gemini, Deepgram, ElevenLabs, Google translate/TTS), with the full
 *   request body and the full response body (streams are teed, not consumed). Every
 *   model SDK in this service (openai v6, @anthropic-ai/sdk, @google/genai,
 *   @langchain/openai) sends through the global `fetch`, so patching it sees them all.
 * - `service.jsonl`: one line per call from ally-be to ally-ai (path, status, timing),
 *   for the swimlane view.
 * - `decisions.jsonl`: `traceDecision(kind, data)` from the deciding code paths, and
 *   every `model_calls` row as it is written.
 *
 * Each line carries the usage context (run, bot, draft, conversation, kind) and the
 * driver's current step, read from `${LLM_TRACE_DIR}/current-step.json`.
 * Auth headers are dropped; anything shaped like a key in a body is masked to its
 * last 4 characters.
 */
import { appendFileSync, mkdirSync, readFileSync, statSync } from 'fs';
import { join } from 'path';
import { randomUUID } from 'crypto';
import { usageContext } from '../../billing/context/usage-context';

const MODEL_HOSTS = [
  'api.openai.com',
  'openrouter.ai',
  'api.anthropic.com',
  'generativelanguage.googleapis.com',
  'aiplatform.googleapis.com',
  'api.deepgram.com',
  'api.elevenlabs.io',
  'translation.googleapis.com',
  'texttospeech.googleapis.com',
  'api.sarvam.ai',
  'api.hume.ai',
];

const DROP_HEADER = /authorization|api[-_]?key|cookie|token|secret|signature/i;
const KEY_SHAPE =
  /\b(sk-[A-Za-z0-9_-]{8,}|sk_[A-Za-z0-9_-]{8,}|AIza[0-9A-Za-z_-]{20,}|Bearer\s+[A-Za-z0-9._~+/=-]{8,})/g;

let dir: string | null = null;
let stepCache: { mtimeMs: number; value: Record<string, unknown> } | null = null;

export function traceOn(): boolean {
  return dir !== null;
}

function mask(text: string): string {
  return text.replace(KEY_SHAPE, (m) => `…${m.slice(-4)}`);
}

function currentStep(): Record<string, unknown> {
  if (!dir) return {};
  const file = join(dir, 'current-step.json');
  try {
    const st = statSync(file);
    if (stepCache && stepCache.mtimeMs === st.mtimeMs) return stepCache.value;
    const value = JSON.parse(readFileSync(file, 'utf8'));
    stepCache = { mtimeMs: st.mtimeMs, value };
    return value;
  } catch {
    return {};
  }
}

function context(): Record<string, unknown> {
  const u = usageContext.current();
  return {
    ...currentStep(),
    usage: u
      ? {
          run_id: u.runId ?? null,
          chatbot_id: u.chatbotId ?? null,
          draft_id: u.draftId ?? null,
          conversation_id: u.conversationId ?? null,
          channel: u.channel ?? null,
          run_kind: u.runKind ?? null,
          blocked_turn: u.blockedTurn ?? null,
          credit_block_reason: u.creditBlockReason ?? null,
        }
      : null,
  };
}

/** The first frames of this service's own code, i.e. the call site. */
function callSite(): string[] {
  const stack = new Error().stack?.split('\n') ?? [];
  return stack
    .slice(2)
    .map((l) => l.trim())
    .filter(
      (l) =>
        (l.includes('/src/') || l.includes('/dist/')) &&
        !l.includes('node_modules') &&
        !l.includes('llm-trace'),
    )
    .slice(0, 6)
    .map((l) => l.replace(/^at\s+/, '').replace(/.*ally-be\//, 'ally-be/'));
}

function write(file: string, line: Record<string, unknown>): void {
  if (!dir) return;
  try {
    appendFileSync(
      join(dir, file),
      mask(JSON.stringify({ service: 'ally-be', ...line })) + '\n',
    );
  } catch {
    // tracing never fails a call
  }
}

/** A deciding step that isn't a model call: crisis, language, limits, routing… */
export function traceDecision(kind: string, data: Record<string, unknown>): void {
  if (!dir) return;
  write('decisions.jsonl', {
    id: randomUUID(),
    ts: new Date().toISOString(),
    kind,
    ...context(),
    site: callSite().slice(0, 3),
    data,
  });
}

function headersOf(h: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  try {
    new Headers(h as HeadersInit).forEach((v, k) => {
      out[k] = DROP_HEADER.test(k) ? '(dropped)' : v;
    });
  } catch {
    /* ignore */
  }
  return out;
}

function parseBody(text: string | null): unknown {
  if (text == null) return null;
  try {
    return JSON.parse(text);
  } catch {
    return text.length > 400_000 ? text.slice(0, 400_000) + '…(cut)' : text;
  }
}

async function bodyText(init: RequestInit | undefined, input: unknown): Promise<string | null> {
  const b = init?.body ?? null;
  if (typeof b === 'string') return b;
  if (b instanceof URLSearchParams) return b.toString();
  if (b instanceof ArrayBuffer || ArrayBuffer.isView(b))
    return Buffer.from(b as ArrayBuffer).toString('utf8');
  if (b && typeof (b as Blob).text === 'function') return '(blob)';
  if (b) return '(stream body)';
  if (input instanceof Request) {
    try {
      return await input.clone().text();
    } catch {
      return null;
    }
  }
  return null;
}

/** Patch the global fetch. Call once, before the app is created. */
export function initLlmTrace(): void {
  const target = process.env.LLM_TRACE_DIR;
  if (!target) return;
  const env = `${process.env.NODE_ENV ?? ''} ${process.env.ENV ?? ''}`.toLowerCase();
  if (env.includes('production')) {
    throw new Error('LLM_TRACE_DIR is set in production: refusing to start the trace writer.');
  }
  mkdirSync(target, { recursive: true });
  dir = target;
  const aiBase = (process.env.AI_SERVICE_API_URL ?? '').replace(/\/$/, '');
  const original = globalThis.fetch.bind(globalThis);

  globalThis.fetch = async (input: any, init?: RequestInit): Promise<Response> => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input?.url;
    let host = '';
    try {
      host = new URL(url).host;
    } catch {
      return original(input, init);
    }
    const isModel = MODEL_HOSTS.some((h) => host === h || host.endsWith('.' + h));
    const isAi = aiBase && url.startsWith(aiBase);
    if (!isModel && !isAi) return original(input, init);

    const id = randomUUID();
    const started = Date.now();
    const ctx = context();
    const site = callSite();
    const reqText = await bodyText(init, input);
    const method = init?.method ?? (input instanceof Request ? input.method : 'GET');
    const reqHeaders = headersOf(init?.headers ?? (input instanceof Request ? input.headers : {}));
    const base = {
      id,
      ts: new Date(started).toISOString(),
      ...ctx,
      site,
      method,
      host,
      path: new URL(url).pathname,
    };

    let res: Response;
    try {
      res = await original(input, init);
    } catch (err) {
      write(isModel ? 'llm.jsonl' : 'service.jsonl', {
        ...base,
        latency_ms: Date.now() - started,
        request: { headers: reqHeaders, body: parseBody(reqText) },
        error: String((err as Error)?.message ?? err),
      });
      throw err;
    }
    const headersAt = Date.now();
    const resHeaders = headersOf(res.headers);
    const copy = res.clone();
    // Read the copy in the background, so a stream reaches the caller as it arrives.
    void copy
      .text()
      .then((text) => {
        const contentType = res.headers.get('content-type') ?? '';
        write(isModel ? 'llm.jsonl' : 'service.jsonl', {
          ...base,
          status: res.status,
          first_byte_ms: headersAt - started,
          latency_ms: Date.now() - started,
          request: {
            headers: isModel ? reqHeaders : pick(reqHeaders, ['x-ally-usage', 'content-type']),
            body: isModel ? parseBody(reqText) : clip(parseBody(reqText)),
          },
          response: {
            headers: pick(resHeaders, [
              'content-type',
              'x-request-id',
              'openai-processing-ms',
              'x-generation-id',
              'request-id',
            ]),
            stream: contentType.includes('event-stream'),
            body: isModel ? parseBody(text) : clip(parseBody(text)),
          },
        });
      })
      .catch(() => undefined);
    return res;
  };
}

function pick(h: Record<string, string>, keys: string[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const k of keys) if (h[k] !== undefined) out[k] = h[k];
  return out;
}

/** ally-be → ally-ai bodies are kept, but long ones are cut (the model lines have the detail). */
function clip(v: unknown): unknown {
  const s = typeof v === 'string' ? v : JSON.stringify(v);
  if (s && s.length > 60_000) return s.slice(0, 60_000) + '…(cut)';
  return v;
}
