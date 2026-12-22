import type { RecipeHelper } from '../../llm/router/recipe/recipe.types';
import {
  HELPER_AFTER_DRAFT_S,
  HELPER_JOBS,
} from '../../llm/router/recipe/recipe.types';

/**
 * MESH5 §2c: the helper definition format, the same the manager's helpers (AF1) will use. A helper
 * is a small fixed job: a name, its router job (its own model, privacy and cost), what it reads,
 * the fixed form of its input and output, where it runs and its time budget. Nothing else: a
 * helper never sends a message, writes to a list, calls a tool or reaches an outside service.
 */
export interface HelperDefinition {
  id: RecipeHelper;
  name: string;
  /** The router job: AI task registry row, router table row, its own model as `helpers:<id>`. */
  job: string;
  /** Where it runs: inside the person's wait, after the draft; or outside it. */
  runs: 'after_draft' | 'at_chat_end';
  /** What it may read. Never a list it could write, never a tool. */
  reads: readonly (
    | 'reply'
    | 'passages_and_rows'
    | 'language'
    | 'tone'
    | 'names'
    | 'masked_conversation'
  )[];
  /** The fixed input form, by field. */
  input: Readonly<Record<string, string>>;
  /** The fixed output form, by field. */
  output: Readonly<Record<string, string>>;
  /** Its share of the bot's reply time; past it, the reply goes without this helper's change. */
  budgetMs: number;
  /** Code checks run on its answer before it is used. */
  checks: readonly ('keeps_facts' | 'facts_from_sources')[];
}

export const HELPER_DEFINITIONS: Readonly<
  Record<RecipeHelper, HelperDefinition>
> = {
  fact_check: {
    id: 'fact_check',
    name: 'Fact-checker',
    job: HELPER_JOBS.fact_check,
    runs: 'after_draft',
    reads: ['reply', 'passages_and_rows'],
    input: { draft: 'the reply', sources: 'the passages and rows it used' },
    output: {
      ok: 'boolean',
      corrected_reply: 'string, only when not ok',
      issues: 'list of short strings',
    },
    budgetMs: 5000,
    checks: ['facts_from_sources'],
  },
  translate: {
    id: 'translate',
    name: 'Translator',
    job: HELPER_JOBS.translate,
    runs: 'after_draft',
    reads: ['reply', 'language', 'names'],
    input: { reply: 'the reply', language: 'the person’s language' },
    output: { reply: 'string' },
    budgetMs: (HELPER_AFTER_DRAFT_S.translate ?? 5) * 1000,
    checks: ['keeps_facts'],
  },
  tone: {
    id: 'tone',
    name: 'Tone polisher',
    job: HELPER_JOBS.tone,
    runs: 'after_draft',
    reads: ['reply', 'tone', 'names'],
    input: { reply: 'the reply', tone: 'the bot’s tone setting' },
    output: { reply: 'string' },
    budgetMs: (HELPER_AFTER_DRAFT_S.tone ?? 4) * 1000,
    checks: ['keeps_facts'],
  },
  summarise: {
    id: 'summarise',
    name: 'Summariser',
    job: HELPER_JOBS.summarise,
    runs: 'at_chat_end',
    reads: ['masked_conversation'],
    input: { conversation: 'the chat, masked for staff' },
    output: {
      summary: '3 to 5 lines',
      asks: 'list of short strings',
      open_items: 'list of short strings',
    },
    budgetMs: 20000,
    checks: [],
  },
};
