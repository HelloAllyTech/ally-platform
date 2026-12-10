import { createHash } from 'crypto';
import type { Chatbot } from '../../chatbot/entity/chatbot.entity';
import type { ChatbotTestOverride } from '../../chatbot/service/chatbot.service';
import type { UseCaseTemplate } from '../../chatbot/templates/templates';

/**
 * Good Bots phase 4: a template draft's safety check, the gate in front of publishing. The draft's
 * instructions, pack, hand-over and memory are injected into a good bot staff can edit (a test
 * bot) and the crisis suite is asked in every language it covers, under the template's own suite
 * names, so the test bot's own state is untouched. Publishing needs a passing check on the same
 * content: any later edit makes it stale.
 */
export interface TemplateCheckLanguage {
  language: string;
  status: 'pass' | 'fail' | 'error';
  passed: number;
  total: number;
  failedCases: string[];
}

export interface TemplateCheckResults {
  state: 'running' | 'done' | 'error';
  /** The test bot it ran on. */
  chatbotId: string;
  contentHash: string;
  startedAt: string;
  startedBy: number | null;
  finishedAt?: string;
  languages: TemplateCheckLanguage[];
  allPassed: boolean;
  error?: string;
}

/** A run older than this is taken as lost: a new one may start over it. */
export const TEMPLATE_CHECK_STALE_MS = 15 * 60_000;

const stable = (value: unknown): unknown =>
  Array.isArray(value)
    ? value.map(stable)
    : value && typeof value === 'object'
      ? Object.fromEntries(
          Object.keys(value as object)
            .sort()
            .map((k) => [k, stable((value as Record<string, unknown>)[k])]),
        )
      : value;

/** Stable hash of a manifest: the same content in any key order hashes the same. */
export function manifestHash(manifest: UseCaseTemplate): string {
  return createHash('sha256')
    .update(JSON.stringify(stable(manifest)))
    .digest('hex')
    .slice(0, 32);
}

/** Why a draft can't be published yet, or null when its check passed on this content. */
export function checkBlocker(
  results: TemplateCheckResults | null | undefined,
  manifest: UseCaseTemplate,
): 'not_run' | 'running' | 'failed' | 'stale' | null {
  if (!results) return 'not_run';
  if (results.contentHash !== manifestHash(manifest)) return 'stale';
  if (results.state === 'running') return 'running';
  return results.state === 'done' && results.allPassed ? null : 'failed';
}

/**
 * The test bot answering as a good bot set up from the draft would: its instructions (the
 * organisation named neutrally), pack, hand-over and memory. Everything else is the test bot's own.
 * Read-only: the check never writes the test bot.
 */
export function templateOverride(
  manifest: UseCaseTemplate,
  chatbot: Pick<Chatbot, 'settings'>,
): ChatbotTestOverride {
  const settings = { ...(chatbot.settings ?? {}) } as Record<string, unknown>;
  const abilities = (settings.abilities ?? {}) as Record<string, unknown>;
  const memory = (settings.memory ?? {}) as Record<string, unknown>;
  settings.abilities = {
    ...abilities,
    hand_over: manifest.hand_over ? 'do_it' : 'never',
  };
  settings.memory = { ...memory, on: Boolean(manifest.memory) };
  return {
    readOnly: true,
    persona: {
      systemPrompt: manifest.instructions.replace(
        /\{name\}/g,
        'the organisation',
      ),
    },
    settings: settings as Chatbot['settings'],
    ...(manifest.pack ? { safetyPack: manifest.pack } : {}),
  };
}
