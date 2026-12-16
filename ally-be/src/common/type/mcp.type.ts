/**
 * Shapes shared by the MCP servers ally-be serves to coding agents (Context Library, Product
 * Manual, Roleplay Lab, Blog, and the one Ally MCP that carries them all). Each server speaks
 * stateless JSON-RPC over one POST; these are the parts of its answers a tool set supplies.
 */

/**
 * Hints a client may use to decide which calls need a person's yes (MCP tool annotations).
 * Claude Code shows them; a person can then allow the read-only tools and be asked for the rest.
 */
export interface McpToolAnnotations {
  title?: string;
  readOnlyHint?: boolean;
  destructiveHint?: boolean;
  idempotentHint?: boolean;
  openWorldHint?: boolean;
}

/** One tool as `tools/list` describes it. */
export interface McpToolDefinition {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
  annotations?: McpToolAnnotations;
}

/** A `tools/call` result: text, flagged when it is an error the agent should read and fix. */
export interface McpToolResult {
  content: Array<{ type: 'text'; text: string }>;
  isError?: boolean;
}

/** One prompt as `prompts/list` describes it. */
export interface McpPromptDefinition {
  name: string;
  description: string;
  arguments: Array<{ name: string; description: string; required: boolean }>;
}

/** A `prompts/get` result. */
export interface McpPromptResult {
  description: string;
  messages: Array<{
    role: 'user';
    content: { type: 'text'; text: string };
  }>;
}
