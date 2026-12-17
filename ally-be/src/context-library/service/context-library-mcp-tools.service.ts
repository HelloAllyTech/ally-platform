import { Injectable } from '@nestjs/common';
import type {
  McpPromptDefinition,
  McpPromptResult,
  McpToolDefinition,
  McpToolResult,
} from 'src/common/type/mcp.type';
import { ClUseCase } from '../enum/context-library.enum';
import { COLLECTION_PROFILES } from '../profiles';
import { ContextAccessService } from './context-access.service';
import { ContextToolNames, ContextToolsService } from './context-tools.service';

const ENGINEER_TOOLS: ContextToolNames = {
  search: 'search_context',
  get: 'get_chunks',
  libraryLabel:
    "Ally's Context Library (product, UX, engineering and learning-design guidance, plus Builder and Bug Hunter lessons)",
  noun: 'item',
  nounPlural: 'items',
  when:
    'Use it whenever a product or engineering judgement comes up — before writing a plan, and ' +
    'mid-implementation at an empty, loading, edge or failure state, a user-facing label, what a ' +
    'view shows, or a threshold, limit or cadence.',
  facets: [
    {
      name: 'collection',
      facet: '__collection',
      description: 'Optional: search one collection (see list_collections)',
    },
  ],
};

export const CONTEXT_LIBRARY_MCP_INSTRUCTIONS =
  'Search the Context Library whenever a product or engineering judgement comes up — before ' +
  'a plan and mid-implementation. Cite item codes like [FP-0142] where guidance changed a ' +
  'decision. Never claim the library does or does not cover something: an empty search is not a gap.';

const PLANNING_PROMPT: McpPromptDefinition = {
  name: 'planning_context',
  description: 'Guidance for a whole task, before you plan it.',
  arguments: [
    {
      name: 'task_description',
      description: 'What you are about to build',
      required: true,
    },
  ],
};

const text = (value: unknown): McpToolResult => ({
  content: [
    {
      type: 'text',
      text: typeof value === 'string' ? value : JSON.stringify(value, null, 2),
    },
  ],
});

/**
 * The engineers' Context Library tools and prompt, as both MCP servers serve them: the one Ally MCP
 * (`amk_` keys) and the Context Library's own endpoint, which takes only the platform service key
 * (Builder's runner). Read-only, and only ever what the `mcp_dev` use case is granted. `sessionId`
 * is what a search is logged under.
 */
@Injectable()
export class ContextLibraryMcpToolsService {
  constructor(
    private readonly tools: ContextToolsService,
    private readonly access: ContextAccessService,
  ) {}

  definitions(): McpToolDefinition[] {
    return [
      ...this.tools.definitions(ENGINEER_TOOLS).map((t) => ({
        name: t.name,
        description: t.description,
        inputSchema: t.input_schema,
      })),
      {
        name: 'list_collections',
        description:
          'The collections engineers can search, with what each holds.',
        inputSchema: { type: 'object', properties: {} },
      },
    ];
  }

  prompts(): McpPromptDefinition[] {
    return [PLANNING_PROMPT];
  }

  /** The prompt's answer, or a string saying what is wrong with the request. */
  async getPrompt(
    name: string,
    args: Record<string, any>,
    sessionId: string,
  ): Promise<McpPromptResult | string> {
    if (name !== PLANNING_PROMPT.name) return 'Unknown prompt';
    const task = String(args?.task_description ?? '').trim();
    if (task.length < 3) return 'task_description is required';
    const result = await this.tools.runSearch(
      ClUseCase.MCP_DEV,
      ENGINEER_TOOLS,
      { queries: [task], limit: 8 },
      { sessionId },
    );
    return {
      description: 'Context Library guidance for this task',
      messages: [
        {
          role: 'user',
          content: {
            type: 'text',
            text:
              `Guidance from Ally's Context Library for: ${task}\n\n` +
              ((
                result.modelResult.results as
                  | Array<{ card: string }>
                  | undefined
              )
                ?.map((r) => r.card)
                .join('\n\n') ||
                String(
                  result.modelResult.message ??
                    result.modelResult.note ??
                    'No confident match.',
                )),
          },
        },
      ],
    };
  }

  async call(
    name: string,
    args: Record<string, any>,
    sessionId: string,
  ): Promise<McpToolResult> {
    if (name === 'list_collections') {
      const grants = await this.access.grantedCollections(ClUseCase.MCP_DEV);
      return text(
        grants.map((g) => {
          const p =
            COLLECTION_PROFILES[
              g.collectionId as keyof typeof COLLECTION_PROFILES
            ];
          return { id: g.collectionId, name: p?.name, holds: p?.nounPlural };
        }),
      );
    }
    if (name === ENGINEER_TOOLS.search) {
      const collections = args?.collection
        ? [String(args.collection)]
        : undefined;
      if (collections) {
        const { denied } = await this.access.resolve(
          ClUseCase.MCP_DEV,
          collections,
        );
        if (denied.length)
          return {
            ...text(`Engineers cannot search ${denied.join(', ')}.`),
            isError: true,
          };
      }
      const result = await this.tools.runSearch(
        ClUseCase.MCP_DEV,
        { ...ENGINEER_TOOLS, facets: [] },
        args ?? {},
        { sessionId, collections },
      );
      return text(result.modelResult);
    }
    if (name === ENGINEER_TOOLS.get) {
      const result = await this.tools.runGet(
        ClUseCase.MCP_DEV,
        ENGINEER_TOOLS,
        args,
        { sessionId },
      );
      return text(result.modelResult);
    }
    return { ...text(`Unknown tool "${name}"`), isError: true };
  }
}
