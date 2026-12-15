import { ApiEndpoints, HttpMethod, TAG_TYPES } from "@constants";

import { baseAPI } from "./baseApi";

/**
 * The one Ally MCP (ally-be `src/ally-mcp`): personal `amk_` keys that give Claude Code every tool
 * set they carry (Context Library, Product Manual, Roleplay Lab, Blog, Ally admin) through one
 * server. Each tool set needs the same toggle and permission as its own Connect Claude Code
 * screen; Ally admin needs the "Ally admin in Claude Code" toggle.
 */

export type AllyMcpToolsetId =
  | "context_library"
  | "product_manual"
  | "roleplay_lab"
  | "blog"
  | "admin";

export interface AllyMcpToolset {
  id: AllyMcpToolsetId;
  name: string;
  /** Whether you may put it on a key now. */
  available: boolean;
}

export interface AllyMcpKey {
  id: string;
  label: string;
  keyPrefix: string;
  toolsets: AllyMcpToolsetId[];
  labWrite: boolean;
  /** With Ally admin: may also change things, not only read. */
  adminWrite: boolean;
  /** When the key stops working; set for keys that carry Ally admin. */
  expiresAt: string | null;
  lastUsedAt: string | null;
  createdAt: string;
}

export interface CreateAllyMcpKeyBody {
  label: string;
  toolsets: AllyMcpToolsetId[];
  labWrite?: boolean;
  adminWrite?: boolean;
}

export const allyMcpApi = baseAPI.injectEndpoints({
  endpoints: builder => ({
    getAllyMcpToolsets: builder.query<{ toolsets: AllyMcpToolset[] }, void>({
      query: () => ({ url: ApiEndpoints.ALLY_MCP.TOOLSETS, method: HttpMethod.GET }),
    }),
    getAllyMcpKeys: builder.query<{ keys: AllyMcpKey[] }, void>({
      query: () => ({ url: ApiEndpoints.ALLY_MCP.KEYS, method: HttpMethod.GET }),
      providesTags: [TAG_TYPES.ALLY_MCP_KEYS],
    }),
    createAllyMcpKey: builder.mutation<AllyMcpKey & { key: string }, CreateAllyMcpKeyBody>({
      query: body => ({ url: ApiEndpoints.ALLY_MCP.KEYS, method: HttpMethod.POST, body }),
      invalidatesTags: [TAG_TYPES.ALLY_MCP_KEYS],
    }),
    revokeAllyMcpKey: builder.mutation<void, string>({
      query: id => ({ url: ApiEndpoints.ALLY_MCP.KEY(id), method: HttpMethod.DELETE }),
      invalidatesTags: [TAG_TYPES.ALLY_MCP_KEYS],
    }),
  }),
});

export const {
  useGetAllyMcpToolsetsQuery,
  useGetAllyMcpKeysQuery,
  useCreateAllyMcpKeyMutation,
  useRevokeAllyMcpKeyMutation,
} = allyMcpApi;
