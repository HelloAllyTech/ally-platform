import { FeatureToggleKey } from 'src/authorization/constants/admin-feature-toggle.constants';
import { PERMISSIONS } from 'src/authorization/constants/permissions.constants';

/** Every Ally MCP key starts with this; the rest is 24 random bytes, base64url. */
export const ALLY_MCP_KEY_PREFIX = 'amk_';

/**
 * Requests per key per minute, across every tool set. Each of the four servers it replaces
 * allows 60; one key now carries all four, so it gets twice that, still small for a leaked key.
 */
export const ALLY_MCP_RATE_PER_MINUTE = 120;
export const ALLY_MCP_RATE_PREFIX = 'ally-mcp:rate:';

/** The tool sets one Ally MCP key can carry: one per MCP server ally-be already serves. */
export enum AllyMcpToolset {
  CONTEXT_LIBRARY = 'context_library',
  PRODUCT_MANUAL = 'product_manual',
  ROLEPLAY_LAB = 'roleplay_lab',
  BLOG = 'blog',
  /** Ally admin: find, read and (with `admin_write`) change anything its owner can, as them. */
  ADMIN = 'admin',
}

/**
 * A key that carries the admin tools stops working this many days after it is made: it can do
 * whatever its owner can in Ally admin, so it must not outlive the laptop it was made for.
 */
export const ALLY_MCP_ADMIN_KEY_DAYS = 90;

export const ALLY_MCP_TOOLSET_IDS = Object.values(AllyMcpToolset);

export interface AllyMcpToolsetGate {
  id: AllyMcpToolset;
  /** As the admin dashboard names it. */
  name: string;
  /**
   * The feature toggle its owner must hold, or null when the permissions alone decide (the
   * admin tools: every platform admin may carry them).
   */
  toggle: FeatureToggleKey | null;
  /** And every one of these permissions. */
  permissions: string[];
}

/**
 * Who may put a tool set on a key, and keep using it: the same gate as that tool set's own key
 * routes (Context Library → Connect Claude Code, Product Manual agent keys, Roleplay Lab →
 * Connect Claude Code, Blog → Connect Claude). Checked again on every request, so a key stops
 * carrying a tool set the moment its owner loses the toggle or the permission.
 */
export const ALLY_MCP_TOOLSET_GATES: AllyMcpToolsetGate[] = [
  {
    id: AllyMcpToolset.CONTEXT_LIBRARY,
    name: 'Context Library',
    toggle: FeatureToggleKey.CONTEXT_LIBRARY,
    permissions: [PERMISSIONS.VIEW_CONTEXT_LIBRARY],
  },
  {
    id: AllyMcpToolset.PRODUCT_MANUAL,
    name: 'Product Manual',
    toggle: FeatureToggleKey.PRODUCT_ROADMAP_MANAGE,
    permissions: [PERMISSIONS.SYSTEM_ACCESS],
  },
  {
    id: AllyMcpToolset.ROLEPLAY_LAB,
    name: 'Roleplay Lab',
    toggle: FeatureToggleKey.ROLEPLAY_LAB,
    permissions: [PERMISSIONS.SYSTEM_ACCESS],
  },
  {
    id: AllyMcpToolset.BLOG,
    name: 'Blog',
    toggle: FeatureToggleKey.BLOG,
    permissions: [PERMISSIONS.EDIT_BLOG],
  },
  {
    id: AllyMcpToolset.ADMIN,
    name: 'Ally admin',
    // No toggle: every platform admin. The tools act as the key's owner, so they reach only what
    // that admin already can in Ally admin.
    toggle: null,
    permissions: [PERMISSIONS.SYSTEM_ACCESS],
  },
];
