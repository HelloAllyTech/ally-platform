import { AgentToolDefinition } from 'src/llm-agent/type/agent-llm.type';
import { MANUAL_SYNC_LIMITS } from '../constants/manual-agent.constants';
import type {
  ManualSyncDraftKind,
  ManualSyncDraftOp,
} from '../entity/manual-sync-draft.entity';
import { ManualPage } from '../entity/manual-page.entity';
import { pageLossRefusal } from '../util/manual-edit-guard.util';
import { quoteInDiff } from '../util/manual-sync-diff.util';
import { isValidSlug } from '../util/manual-slug.util';
import type { ManualToolOutcome } from './manual-agent-core';

export interface PendingDraft {
  kind: ManualSyncDraftKind;
  pageSlug: string;
  op: ManualSyncDraftOp;
  reason: string;
  evidence: string[];
}

export interface EditorToolDeps {
  /** A live page by slug, or null. */
  getPage(slug: string): Promise<ManualPage | null>;
  listPages(): Promise<Array<{ slug: string; title: string; summary: string }>>;
  scrub(text: string): { ok: true } | { ok: false; reason: string };
}

const fail = (message: string): ManualToolOutcome => ({
  modelResult: JSON.stringify({ ok: false, error: message }),
  summary: message,
  ok: false,
});

const evidenceSchema = {
  type: 'array',
  items: { type: 'string' },
  description:
    'One to eight lines copied exactly from the diff that show the change. Code checks each is in the diff.',
};

export const EDITOR_TOOL_DEFINITIONS: AgentToolDefinition[] = [
  {
    name: 'list_manual_pages',
    description: 'Every page: slug, title, one-line summary.',
    input_schema: { type: 'object', properties: {} },
  },
  {
    name: 'read_manual_page',
    description: 'One page in full, by slug.',
    input_schema: {
      type: 'object',
      properties: { slug: { type: 'string' } },
      required: ['slug'],
    },
  },
  {
    name: 'propose_replace',
    description:
      'Change one passage of a page. old_text must appear in the page exactly once, copied exactly; new_text ' +
      'replaces it. Change only what the diff proves. Leave new_text empty only to delete a statement the diff ' +
      'shows no longer holds.',
    input_schema: {
      type: 'object',
      properties: {
        slug: { type: 'string' },
        old_text: { type: 'string' },
        new_text: { type: 'string' },
        reason: { type: 'string' },
        evidence: evidenceSchema,
      },
      required: ['slug', 'old_text', 'new_text', 'reason', 'evidence'],
    },
  },
  {
    name: 'propose_insert_after',
    description:
      'Add text to a page right after a passage. after_text must appear in the page exactly once.',
    input_schema: {
      type: 'object',
      properties: {
        slug: { type: 'string' },
        after_text: { type: 'string' },
        new_text: { type: 'string' },
        reason: { type: 'string' },
        evidence: evidenceSchema,
      },
      required: ['slug', 'after_text', 'new_text', 'reason', 'evidence'],
    },
  },
  {
    name: 'propose_new_page',
    description:
      'Propose a page for something the manual does not cover at all (check list_manual_pages first).',
    input_schema: {
      type: 'object',
      properties: {
        slug: { type: 'string' },
        title: { type: 'string' },
        summary: { type: 'string' },
        parent_slug: { type: 'string' },
        body: { type: 'string' },
        reason: { type: 'string' },
        evidence: evidenceSchema,
      },
      required: ['slug', 'title', 'summary', 'body', 'reason', 'evidence'],
    },
  },
  {
    name: 'no_change',
    description:
      'Say the manual already says what the code now does, or that the change is not something the manual describes.',
    input_schema: {
      type: 'object',
      properties: { reason: { type: 'string' } },
      required: ['reason'],
    },
  },
];

/**
 * The editor's tools for ONE commit. Every proposal is validated in code: the page exists, the quoted
 * passage is found exactly once, the result passes the scrubber and the page-loss guard, and every
 * evidence line is really in the diff. A proposal that fails comes back as a tool error the model can
 * correct; nothing is stored for it. Pages are tracked as edited so a second proposal on the same page
 * sees the first.
 */
export class ManualSyncEditorTools {
  readonly drafts: PendingDraft[] = [];
  noChange: string | null = null;
  private readonly working = new Map<string, string>();

  constructor(
    private readonly deps: EditorToolDeps,
    private readonly diffText: string,
  ) {}

  describe(name: string, input: Record<string, unknown>): string {
    const slug = typeof input?.slug === 'string' ? input.slug : '';
    switch (name) {
      case 'list_manual_pages':
        return 'Listing manual pages';
      case 'read_manual_page':
        return `Reading ${slug}`;
      case 'no_change':
        return 'No manual change needed';
      default:
        return `Drafting a change to ${slug}`;
    }
  }

  async execute(
    name: string,
    input: Record<string, unknown>,
  ): Promise<ManualToolOutcome> {
    try {
      switch (name) {
        case 'list_manual_pages':
          return this.list();
        case 'read_manual_page':
          return await this.read(String(input?.slug ?? ''));
        case 'propose_replace':
          return await this.edit('replace', input);
        case 'propose_insert_after':
          return await this.edit('insert_after', input);
        case 'propose_new_page':
          return await this.newPage(input);
        case 'no_change':
          this.noChange = String(input?.reason ?? '').slice(0, 500);
          return {
            modelResult: JSON.stringify({ ok: true }),
            summary: 'Noted',
            ok: true,
          };
        default:
          return fail(`Unknown tool ${name}.`);
      }
    } catch (error) {
      // Tools never throw into the model.
      return fail(`That did not work: ${(error as Error)?.message ?? 'error'}`);
    }
  }

  private async list(): Promise<ManualToolOutcome> {
    const pages = await this.deps.listPages();
    return {
      modelResult: JSON.stringify({ ok: true, pages }),
      summary: `${pages.length} pages`,
      ok: true,
    };
  }

  private async body(slug: string): Promise<string | null> {
    if (this.working.has(slug)) return this.working.get(slug)!;
    const page = await this.deps.getPage(slug);
    return page ? page.body : null;
  }

  private async read(slug: string): Promise<ManualToolOutcome> {
    const page = await this.deps.getPage(slug);
    if (!page) return fail(`No page "${slug}". Use list_manual_pages.`);
    const body = this.working.get(slug) ?? page.body;
    return {
      modelResult: JSON.stringify({
        ok: true,
        slug,
        title: page.title,
        summary: page.summary,
        surfaces: page.surfaces,
        body,
      }),
      summary: `Read ${slug}`,
      ok: true,
    };
  }

  private checkEvidence(raw: unknown): string[] | string {
    if (!Array.isArray(raw) || !raw.length) {
      return 'Give at least one line copied from the diff as evidence.';
    }
    const lines = raw
      .filter((x): x is string => typeof x === 'string')
      .slice(0, MANUAL_SYNC_LIMITS.EVIDENCE_MAX)
      .map((x) => x.slice(0, MANUAL_SYNC_LIMITS.EVIDENCE_QUOTE_MAX));
    const missing = lines.find((q) => !quoteInDiff(q, this.diffText));
    if (!lines.length || missing !== undefined) {
      return `This evidence line is not in the diff (copy it exactly, at least 8 characters): "${(missing ?? '').slice(0, 80)}"`;
    }
    return lines;
  }

  private async edit(
    kind: 'replace' | 'insert_after',
    input: Record<string, unknown>,
  ): Promise<ManualToolOutcome> {
    const slug = String(input?.slug ?? '');
    const anchor = String(
      (kind === 'replace' ? input?.old_text : input?.after_text) ?? '',
    );
    const newText = String(input?.new_text ?? '');
    const reason = String(input?.reason ?? '').slice(0, 1000);
    if (!anchor.trim()) return fail('Quote the passage you are changing.');
    if (kind === 'insert_after' && !newText.trim()) {
      return fail('new_text is empty: say what to add.');
    }
    const current = await this.body(slug);
    if (current === null)
      return fail(`No page "${slug}". Use list_manual_pages.`);
    const first = current.indexOf(anchor);
    if (first < 0) {
      return fail(
        'That passage is not on the page. Read the page and copy it exactly.',
      );
    }
    if (current.indexOf(anchor, first + 1) >= 0) {
      return fail(
        'That passage appears more than once. Quote a longer, unique passage.',
      );
    }
    const evidence = this.checkEvidence(input?.evidence);
    if (typeof evidence === 'string') return fail(evidence);

    const next =
      kind === 'replace'
        ? current.replace(anchor, () => newText)
        : current.replace(anchor, () => anchor + newText);
    const scrubbed = this.deps.scrub(newText);
    if (!scrubbed.ok) return fail(scrubbed.reason);
    const loss = pageLossRefusal(current, next);
    if (loss) return fail(loss);

    this.working.set(slug, next);
    this.drafts.push({
      kind,
      pageSlug: slug,
      op:
        kind === 'replace'
          ? { type: 'replace', oldText: anchor, newText }
          : { type: 'insert_after', afterText: anchor, newText },
      reason,
      evidence,
    });
    return {
      modelResult: JSON.stringify({ ok: true, recorded: true }),
      summary: `Drafted a change to ${slug}`,
      ok: true,
    };
  }

  private async newPage(
    input: Record<string, unknown>,
  ): Promise<ManualToolOutcome> {
    const slug = String(input?.slug ?? '');
    if (!isValidSlug(slug)) {
      return fail(
        'A slug is lowercase letters and digits joined by single hyphens.',
      );
    }
    if (await this.deps.getPage(slug)) {
      return fail(`A page "${slug}" already exists: change it instead.`);
    }
    const body = String(input?.body ?? '');
    const title = String(input?.title ?? '').trim();
    if (!title || !body.trim())
      return fail('A new page needs a title and a body.');
    const scrubbed = this.deps.scrub(`${title}\n${body}`);
    if (!scrubbed.ok) return fail(scrubbed.reason);
    const evidence = this.checkEvidence(input?.evidence);
    if (typeof evidence === 'string') return fail(evidence);
    const parent =
      typeof input?.parent_slug === 'string' && input.parent_slug
        ? input.parent_slug
        : null;
    this.drafts.push({
      kind: 'new_page',
      pageSlug: slug,
      op: {
        type: 'new_page',
        title,
        summary: String(input?.summary ?? '').slice(0, 500),
        body,
        parentSlug: parent,
      },
      reason: String(input?.reason ?? '').slice(0, 1000),
      evidence,
    });
    return {
      modelResult: JSON.stringify({ ok: true, recorded: true }),
      summary: `Drafted a new page ${slug}`,
      ok: true,
    };
  }
}
