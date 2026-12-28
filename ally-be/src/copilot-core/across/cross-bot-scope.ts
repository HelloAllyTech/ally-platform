import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { TenantScopeService } from '../../authorization/service/tenant-scope.service';
import { PermissionService } from '../../chatbot/access/permission/permission.service';
import { ChatbotAccessService } from '../../chatbot/service/chatbot-access.service';

/** One bot as the scope reads it: its organisation, maker and whether it was removed. */
export interface ScopeBotRow {
  id: string;
  name: string;
  /** The organisation it belongs to (its draft's, else its maker's); null when unknown. */
  org: string | null;
  createdBy: number | null;
  archived: boolean;
  status: string;
}

/** Where the scope reads from: AF1's checks, as the screens use them. */
export interface CrossBotScopeSource {
  /** The bots this person is a member of (the bots list's own read). */
  memberBotIds(userId: number): Promise<string[]>;
  botRows(ids: string[]): Promise<ScopeBotRow[]>;
  /** AF1 §7b: what this person may do on this bot. */
  allowed(userId: number, chatbotId: string): Promise<{ allowed: string[] }>;
  /** The organisations this person may act on; null means every one (Ally staff). */
  tenantIds(userId: number): Promise<string[] | null>;
}

export interface ScopedBot {
  id: string;
  name: string;
  /** The bot the Copilot was opened on. */
  home: boolean;
  /** Spend is shown: they made it and may read usage (get_usage's rule). */
  usage: boolean;
  status: string;
}

export interface CrossBotScope {
  org: string | null;
  bots: ScopedBot[];
}

/**
 * AF3-M: the bots one question may cover. Always ONE organisation, the home bot's, and inside it
 * only the bots this person is a member of, may read (AF1's `bot.read`), that were not removed,
 * and whose organisation is one they may act on (a restricted admin's allowlist; anyone else's own
 * organisation). Ally staff get nothing more here than their own memberships: the staff path is
 * the screens' (it writes a staff-view row), never the Copilot.
 *
 * Anything doubtful is a scope of the home bot alone; a home bot they may not read is no scope.
 */
export async function crossBotScope(
  source: CrossBotScopeSource,
  userId: number,
  homeBotId: string,
): Promise<CrossBotScope> {
  const memberIds = await source.memberBotIds(userId);
  if (!memberIds.includes(homeBotId)) return { org: null, bots: [] };
  const rows = await source.botRows(memberIds);
  const home = rows.find((r) => r.id === homeBotId);
  if (!home || home.archived) return { org: null, bots: [] };
  const homeAllowed = await source.allowed(userId, home.id);
  if (!homeAllowed.allowed.includes('bot.read')) return { org: null, bots: [] };
  const scoped = (r: ScopeBotRow, allowed: string[]): ScopedBot => ({
    id: r.id,
    name: r.name,
    home: r.id === homeBotId,
    usage:
      allowed.includes('usage.read') &&
      r.createdBy != null &&
      Number(r.createdBy) === Number(userId),
    status: r.status,
  });
  const alone = { org: home.org, bots: [scoped(home, homeAllowed.allowed)] };
  if (!home.org) return alone;
  const tenants = await source.tenantIds(userId);
  if (tenants !== null && !tenants.includes(home.org)) return alone;
  const bots: ScopedBot[] = [];
  for (const r of rows) {
    if (r.archived || r.org !== home.org) continue;
    const allowed =
      r.id === homeBotId
        ? homeAllowed.allowed
        : (await source.allowed(userId, r.id)).allowed;
    if (allowed.includes('bot.read')) bots.push(scoped(r, allowed));
  }
  bots.sort((a, b) => Number(b.home) - Number(a.home));
  return { org: home.org, bots };
}

/** The live source: the access service, AF1's permission check and the tenant scope. */
@Injectable()
export class CrossBotScopeService implements CrossBotScopeSource {
  constructor(
    @InjectDataSource() private readonly db: DataSource,
    private readonly access: ChatbotAccessService,
    private readonly permission: PermissionService,
    private readonly tenants: TenantScopeService,
  ) {}

  memberBotIds(userId: number): Promise<string[]> {
    return this.access.accessibleChatbotIds(userId);
  }

  async botRows(ids: string[]): Promise<ScopeBotRow[]> {
    if (!ids.length) return [];
    const rows: Array<{
      id: string;
      name: string;
      org: string | null;
      created_by: number | null;
      archived: boolean;
      status: string;
    }> = await this.db.query(
      `SELECT c.id, c.name, c.status, c.created_by, c.archived_at IS NOT NULL AS archived,
              COALESCE(d.tenant_id::text, u.tenant_id::text) AS org
         FROM chatbots c
         LEFT JOIN bot_drafts d ON d.chatbot_id = c.id
         LEFT JOIN users u ON u.id = c.created_by
        WHERE c.id = ANY($1::uuid[])
        ORDER BY c."createdAt" ASC`,
      [ids],
    );
    // A bot with two drafts in two organisations is no organisation's: it stays alone.
    const orgs = new Map<string, Set<string | null>>();
    for (const r of rows) {
      const set = orgs.get(r.id) ?? new Set();
      set.add(r.org);
      orgs.set(r.id, set);
    }
    const seen = new Set<string>();
    const out: ScopeBotRow[] = [];
    for (const r of rows) {
      if (seen.has(r.id)) continue;
      seen.add(r.id);
      const set = orgs.get(r.id)!;
      out.push({
        id: r.id,
        name: r.name,
        org: set.size === 1 ? r.org : null,
        createdBy: r.created_by,
        archived: Boolean(r.archived),
        status: r.status,
      });
    }
    return out;
  }

  async allowed(userId: number, chatbotId: string) {
    const got = await this.permission.allowedActions(userId, { chatbotId });
    return { allowed: [...got.allowed] };
  }

  tenantIds(userId: number): Promise<string[] | null> {
    return this.tenants.resolveTenantIds(userId);
  }

  scope(userId: number, homeBotId: string): Promise<CrossBotScope> {
    return crossBotScope(this, userId, homeBotId);
  }
}
