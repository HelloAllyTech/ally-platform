import { Injectable } from '@nestjs/common';
import type {
  McpToolDefinition,
  McpToolResult,
} from 'src/common/type/mcp.type';
import { LoggerService } from 'src/logger/logger.service';
import { isValidSlug } from '../util/manual-slug.util';
import { snippetToPlainText } from './manual-plain-text';
import { ManualPageService, toPageRow } from './manual-page.service';
import { ManualProposalService } from './manual-proposal.service';
import { ManualSearchService } from './manual-search.service';

const WHEN_TO_PROPOSE =
  'Call it after changing user-visible behaviour: a screen, label, route, role gate, setting, ' +
  'notification, or limit.';

/**
 * The tools a coding agent sees. Read and propose only: NO tool edits a page (the weekly agent
 * applies proposals). Exported so a test can assert exactly that.
 */
export const MANUAL_MCP_TOOLS: McpToolDefinition[] = [
  {
    name: 'search_manual',
    description:
      "Search Ally's Product Manual (the staff guide to the whole product) by words, to find the " +
      `page your change affects before proposing an update. ${WHEN_TO_PROPOSE}`,
    inputSchema: {
      type: 'object',
      properties: { query: { type: 'string', description: 'A few words' } },
      required: ['query'],
    },
  },
  {
    name: 'read_manual_page',
    description:
      'Read one Product Manual page by slug, to check what it says before proposing a change.',
    inputSchema: {
      type: 'object',
      properties: { slug: { type: 'string' } },
      required: ['slug'],
    },
  },
  {
    name: 'list_manual_pages',
    description:
      "List every Product Manual page (slug, title, section, summary): the manual's table of contents.",
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'propose_manual_change',
    description:
      `Propose an update to the Product Manual. ${WHEN_TO_PROPOSE} You never edit the manual ` +
      'yourself; a weekly agent checks the proposal against master and applies it. Describe what a ' +
      'person now sees or can do, in plain words (no secrets, strategy or personal data). Returns ' +
      'a trailer line to put in the PR description: "Manual: proposal <id>".',
    inputSchema: {
      type: 'object',
      properties: {
        kind: {
          type: 'string',
          enum: ['edit', 'new_page', 'gap'],
          description:
            'edit: an existing page is now wrong; new_page: a new feature needs a page; gap: something is missing',
        },
        pageSlug: {
          type: 'string',
          description:
            'The affected page (from search_manual), when there is one',
        },
        summary: {
          type: 'string',
          description: 'What should change, in one sentence',
        },
        detail: {
          type: 'string',
          description:
            'What the product now does: the screen, label, route, role or limit',
        },
        prRef: {
          type: 'string',
          description: 'The pull request URL or branch',
        },
      },
      required: ['kind', 'summary'],
    },
  },
];

export const MANUAL_MCP_INSTRUCTIONS =
  "Ally's Product Manual describes what staff and users see and can do. " +
  `${WHEN_TO_PROPOSE} Find the affected page with search_manual, then call ` +
  'propose_manual_change and put the returned trailer ("Manual: proposal <id>") in the ' +
  'PR description; if nothing a user sees changed, write "Manual: none — <why>". You ' +
  'cannot edit the manual, and the manual text never goes in the repo.';

/** Who is calling: the key (recorded on a proposal) and the person it belongs to. */
export interface ManualMcpCaller {
  keyId: string;
  ownerId: number | null;
}

/**
 * The Product Manual's tools for coding agents, as both MCP servers serve them: the manual's own
 * (`pmk_` keys) and the one Ally MCP (`amk_` keys). Read and propose only.
 */
@Injectable()
export class ManualMcpToolsService {
  private readonly logger = LoggerService.getInstance(
    ManualMcpToolsService.name,
  );

  constructor(
    private readonly pages: ManualPageService,
    private readonly search: ManualSearchService,
    private readonly proposals: ManualProposalService,
  ) {}

  definitions(): McpToolDefinition[] {
    return MANUAL_MCP_TOOLS;
  }

  async call(
    name: string,
    args: Record<string, any>,
    caller: ManualMcpCaller,
  ): Promise<McpToolResult> {
    const text = (value: unknown, isError = false): McpToolResult => ({
      content: [
        {
          type: 'text',
          text:
            typeof value === 'string' ? value : JSON.stringify(value, null, 2),
        },
      ],
      ...(isError ? { isError: true } : {}),
    });
    try {
      switch (name) {
        case 'search_manual': {
          const q = String(args?.query ?? '').trim();
          if (q.length < 2)
            return text('Search with at least two characters.', true);
          const hits = await this.search.search(q, 10);
          return text(
            hits.map((h) => ({
              slug: h.slug,
              title: h.title,
              section: h.parentTitle,
              snippet: snippetToPlainText(h.snippet),
            })),
          );
        }
        case 'read_manual_page': {
          const slug = String(args?.slug ?? '');
          const page = isValidSlug(slug)
            ? await this.pages.getBySlug(slug)
            : null;
          if (!page) return text(`No page "${slug}". Use search_manual.`, true);
          return text({ ...toPageRow(page), body: page.body });
        }
        case 'list_manual_pages':
          return text(
            (await this.pages.list()).map((p) => ({
              slug: p.slug,
              title: p.title,
              parentSlug: p.parentSlug ?? null,
              kind: p.kind,
              summary: p.summary,
            })),
          );
        case 'propose_manual_change': {
          const proposal = await this.proposals.create({
            kind: args?.kind,
            pageSlug: args?.pageSlug ? String(args.pageSlug) : null,
            summary: String(args?.summary ?? ''),
            detail: args?.detail ? String(args.detail) : '',
            prRef: args?.prRef ? String(args.prRef) : null,
            source: 'coding_agent',
            keyId: caller.keyId,
            submittedBy: caller.ownerId,
          });
          return text({
            ok: true,
            proposalId: proposal.id,
            trailer: `Manual: proposal ${proposal.id}`,
          });
        }
        default:
          return text(`Unknown tool "${name}"`, true);
      }
    } catch (error) {
      // ManualWriteError messages (scrubbed, invalid slug, too long) are written to be read.
      const message = (error as Error)?.message ?? 'The call failed.';
      this.logger.warn(`[PRODUCT_MANUAL] MCP ${name} failed: ${message}`);
      return text({ ok: false, error: message }, true);
    }
  }
}
