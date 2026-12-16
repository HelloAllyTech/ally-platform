/**
 * The Ally MCP's admin tools: Claude Code reads and changes Ally admin as the key's owner, through
 * the same API (and so the same guards, permissions, toggles and tenant scoping) the admin
 * dashboard uses. These constants decide which of the API's actions it can reach at all.
 */

/** HTTP methods the admin tools use: reads are GET; everything else is a change. */
export const ALLY_MCP_ADMIN_READ_METHODS = ['GET'] as const;
export const ALLY_MCP_ADMIN_CHANGE_METHODS = [
  'POST',
  'PUT',
  'PATCH',
  'DELETE',
] as const;
export type AllyMcpAdminMethod =
  | (typeof ALLY_MCP_ADMIN_READ_METHODS)[number]
  | (typeof ALLY_MCP_ADMIN_CHANGE_METHODS)[number];

/** How long one admin call may take before the tool gives up on it. */
export const ALLY_MCP_ADMIN_TIMEOUT_MS = 120_000;

/** The most of an answer handed back, by default and at most (characters). */
export const ALLY_MCP_ADMIN_DEFAULT_MAX_CHARS = 40_000;
export const ALLY_MCP_ADMIN_MAX_CHARS = 120_000;

/** The most a request body may be (characters of JSON). */
export const ALLY_MCP_ADMIN_MAX_BODY_CHARS = 200_000;

export interface AllyMcpAdminDenyRule {
  /**
   * Matched against the action's path template without `/api` (`/v1/users/{id}`) and against the
   * concrete path a call sends (`/v1/users/42`): a call is refused if either matches.
   */
  pattern: RegExp;
  /** Only these methods are refused; every method when absent. */
  methods?: readonly AllyMcpAdminMethod[];
  /** Said to the agent when it asks for one. */
  reason: string;
}

const CHANGES = ALLY_MCP_ADMIN_CHANGE_METHODS;

const SIGN_IN =
  'Signing in, tokens and sessions stay in the Ally apps: an agent never handles them.';
const KEYS =
  'Keys, secrets and the MCP servers themselves are made and managed only in Ally admin, by a person.';
const ACCESS =
  'Who can do what (roles, admins, toggles, logins) is changed only in Ally admin, by a person. Reading it works.';
const SERVICE =
  'This route is called by another service (a webhook, the partner API or an internal call), not by an admin.';

/**
 * Actions the admin tools never reach, whatever the owner may do in the dashboard. The rest of the
 * API is reachable as the owner; their own permissions still decide each call, so this list only
 * ever narrows. Anything left out of the API catalog (`@ApiExcludeEndpoint`) is unreachable too.
 */
export const ALLY_MCP_ADMIN_DENY_RULES: readonly AllyMcpAdminDenyRule[] = [
  // Sign-in, impersonation, sessions and tokens.
  { pattern: /^\/v1\/auth(\/|$)/, reason: SIGN_IN },
  { pattern: /^\/v1\/lab\/eval\/login$/, reason: SIGN_IN },
  { pattern: /^\/v1\/helpline\/guest\/refresh$/, reason: SIGN_IN },
  { pattern: /(^|\/)(token|tokens|device-tokens)(\/|$)/, reason: SIGN_IN },
  { pattern: /(^|\/)impersonat/i, reason: SIGN_IN },
  { pattern: /(^|\/)regenerate-password$/, reason: SIGN_IN },

  // Keys, secrets and the MCP servers (an agent must not mint itself more access).
  { pattern: /^\/v1\/ally-mcp(\/|$)/, reason: KEYS },
  { pattern: /\/mcp$/, reason: KEYS },
  { pattern: /^\/v1\/context-library\/reader-keys(\/|$)/, reason: KEYS },
  { pattern: /^\/v1\/blog-authoring\/keys(\/|$)/, reason: KEYS },
  { pattern: /^\/v1\/product-manual\/admin\/agent-keys(\/|$)/, reason: KEYS },
  { pattern: /^\/v1\/roleplay-lab\/agent-keys(\/|$)/, reason: KEYS },
  { pattern: /^\/v1\/skills-store\/keys(\/|$)/, reason: KEYS },
  { pattern: /^\/v1\/admin\/model-router\/key(\/|$)/, reason: KEYS },
  { pattern: /\/gupshup-key$/, reason: KEYS },
  { pattern: /^\/v1\/admin\/partner-sso(\/|$)/, reason: KEYS },
  { pattern: /^\/v1\/cloud-telephony-integration(\/|$)/, reason: KEYS },

  // Access control: readable, never changed by an agent.
  { pattern: /^\/v1\/authorization\//, methods: CHANGES, reason: ACCESS },
  {
    // A template (`{userId}`) or a concrete id: both are checked.
    pattern: /^\/v1\/users\/[^/]+\/feature-toggles$/,
    methods: CHANGES,
    reason: ACCESS,
  },
  { pattern: /^\/v1\/users\/assign-role$/, reason: ACCESS },
  { pattern: /^\/v1\/users\/role$/, reason: ACCESS },
  { pattern: /^\/v1\/users\/admin-tenants$/, methods: CHANGES, reason: ACCESS },
  { pattern: /^\/v1\/platform-admins(\/|$)/, methods: CHANGES, reason: ACCESS },
  {
    pattern: /^\/v1\/super-duper-admins(\/|$)/,
    methods: CHANGES,
    reason: ACCESS,
  },
  { pattern: /^\/v1\/custom-logins(\/|$)/, reason: ACCESS },

  // The raw cache holds sign-in codes, session-revocation markers and rate-limit counters: reading
  // it could take over an account, and clearing it could undo an ended session.
  {
    pattern: /^\/v1\/cache(\/|$)/,
    reason:
      "The raw cache holds sign-in codes and session markers, so an agent can't read or clear it.",
  },

  // Other services' routes.
  { pattern: /(^|\/)webhooks?(\/|$)/, reason: SERVICE },
  { pattern: /^\/v1\/internal(\/|$)/, reason: SERVICE },
  { pattern: /^\/v1\/partner-sso(\/|$)/, reason: SERVICE },
];

/** Why an action is out of the admin tools' reach, or null when it is reachable. */
export function allyMcpAdminDenial(
  method: string,
  pathTemplate: string,
): string | null {
  const upper = method.toUpperCase() as AllyMcpAdminMethod;
  for (const rule of ALLY_MCP_ADMIN_DENY_RULES) {
    if (rule.methods && !rule.methods.includes(upper)) continue;
    if (rule.pattern.test(pathTemplate)) return rule.reason;
  }
  return null;
}

/**
 * JSON fields whose values the admin tools never hand back, whatever route returns them: matched
 * on the field's name, lower-cased, without `_` or `-`. Exact names, so `tokenCount` or
 * `keyPrefix` still show; plus any name ending in one of the suffixes.
 */
const SECRET_FIELDS = new Set([
  'password',
  'passwordhash',
  'secret',
  'token',
  'apikey',
  'accesstoken',
  'refreshtoken',
  'idtoken',
  'authtoken',
  'bearertoken',
  'sessiontoken',
  'credentials',
  'credential',
  'privatekey',
  'keyhash',
  'otp',
  'otpcode',
  'magiclinktoken',
  'authorization',
  'cookie',
]);
const SECRET_SUFFIXES = ['secret', 'password', 'apikey', 'privatekey'];

export const ALLY_MCP_HIDDEN = '[hidden]';

/** Whether a JSON field's value is withheld from the agent. */
export function isAllyMcpSecretField(name: string): boolean {
  const key = name.toLowerCase().replace(/[_-]/g, '');
  return (
    SECRET_FIELDS.has(key) || SECRET_SUFFIXES.some((end) => key.endsWith(end))
  );
}

/** A copy of a parsed JSON answer with every secret-named field's value replaced. */
export function hideAllyMcpSecrets(value: unknown, depth = 0): unknown {
  if (depth > 40 || value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) {
    return value.map((item) => hideAllyMcpSecrets(item, depth + 1));
  }
  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>).map(([key, item]) => [
      key,
      isAllyMcpSecretField(key) && item !== null && item !== undefined
        ? ALLY_MCP_HIDDEN
        : hideAllyMcpSecrets(item, depth + 1),
    ]),
  );
}

/**
 * The same, for an answer that could not be parsed (cut short, or not quite JSON): every
 * `"name": value` pair whose name looks like a secret has its value replaced in the text.
 */
export function hideAllyMcpSecretsInText(text: string): string {
  return text.replace(
    /"([A-Za-z0-9_-]{1,64})"(\s*:\s*)("(?:[^"\\]|\\.)*"|-?\d[\d.eE+-]*|true|false)/g,
    (pair, name: string, colon: string) =>
      isAllyMcpSecretField(name)
        ? `"${name}"${colon}"${ALLY_MCP_HIDDEN}"`
        : pair,
  );
}
