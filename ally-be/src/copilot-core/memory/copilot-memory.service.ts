import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import {
  MEMORY_FILE_NAME,
  checkMemoryLine,
  headOf,
  withLine,
  type MemoryFile,
  type MemoryLineCheck,
  type MemoryOwner,
  type MemoryScope,
  type MemoryWriter,
} from './copilot-memory';

const OWNER_COLUMN: Readonly<Record<MemoryScope, string>> = {
  bot: 'chatbot_id',
  builder: 'user_id',
  org: 'tenant_id',
};

const ownerValue = (owner: MemoryOwner): string | number =>
  owner.scope === 'bot'
    ? owner.chatbotId
    : owner.scope === 'builder'
      ? owner.userId
      : owner.tenantId;

/**
 * AF1 §9: stores the Copilot's memory files (`copilot_memory_files`) and a revision for every
 * write (`copilot_memory_revisions`). Every line passes `checkMemoryLine` first. Nothing calls it
 * unless MANAGER_ENABLED is on (only the core's gateway does).
 */
@Injectable()
export class CopilotMemoryService {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  async read(owner: MemoryOwner): Promise<MemoryFile> {
    const col = OWNER_COLUMN[owner.scope];
    const [row] = (await this.dataSource.query(
      `SELECT body, version FROM copilot_memory_files WHERE scope = $1 AND ${col} = $2`,
      [owner.scope, ownerValue(owner)],
    )) as { body: string; version: number }[];
    return {
      scope: owner.scope,
      name: MEMORY_FILE_NAME[owner.scope],
      body: row?.body ?? '',
      version: row ? Number(row.version) : 0,
    };
  }

  /** The heads the Copilot reads at `load`: this bot's NOTES, this builder's, and the org's. */
  async heads(input: {
    chatbotId: string;
    userId: number;
  }): Promise<Record<string, { version: number; head: string }>> {
    const tenantId = await this.tenantOf(input.userId);
    const owners: MemoryOwner[] = [
      { scope: 'bot', chatbotId: input.chatbotId },
      { scope: 'builder', userId: input.userId },
      ...(tenantId ? [{ scope: 'org' as const, tenantId }] : []),
    ];
    const out: Record<string, { version: number; head: string }> = {};
    for (const owner of owners) {
      const file = await this.read(owner);
      out[file.name] = { version: file.version, head: headOf(file.body) };
    }
    return out;
  }

  /** One line added to a file, as a new revision. Refused (nothing saved) when the line fails the hook. */
  async append(
    owner: MemoryOwner,
    text: string,
    by: { kind: MemoryWriter; userId?: number | null; reason: string },
  ): Promise<MemoryLineCheck & { version?: number }> {
    const check = checkMemoryLine(text);
    if (!check.ok) return check;
    const col = OWNER_COLUMN[owner.scope];
    const name = MEMORY_FILE_NAME[owner.scope];
    return this.dataSource.transaction(async (m) => {
      const [row] = (await m.query(
        `SELECT id, body, version FROM copilot_memory_files
          WHERE scope = $1 AND ${col} = $2 FOR UPDATE`,
        [owner.scope, ownerValue(owner)],
      )) as { id: string; body: string; version: number }[];
      const body = withLine(row?.body ?? '', check.line);
      let id: string;
      let version: number;
      if (row) {
        version = Number(row.version) + 1;
        id = row.id;
        await m.query(
          `UPDATE copilot_memory_files
              SET body = $2, version = $3, updated_by_kind = $4, updated_by_user = $5, updated_at = now()
            WHERE id = $1`,
          [id, body, version, by.kind, by.userId ?? null],
        );
      } else {
        version = 1;
        const [created] = (await m.query(
          `INSERT INTO copilot_memory_files (scope, ${col}, name, body, version, updated_by_kind, updated_by_user)
           VALUES ($1, $2, $3, $4, 1, $5, $6) RETURNING id`,
          [
            owner.scope,
            ownerValue(owner),
            name,
            body,
            by.kind,
            by.userId ?? null,
          ],
        )) as { id: string }[];
        id = created.id;
      }
      await m.query(
        `INSERT INTO copilot_memory_revisions (file_id, version, body, reason, by_kind, by_user)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [id, version, body, by.reason, by.kind, by.userId ?? null],
      );
      return { ...check, version };
    });
  }

  /** The user's organisation, when it is one (users.tenant_id is text; tenants.id is a uuid). */
  private async tenantOf(userId: number): Promise<string | null> {
    const [row] = (await this.dataSource.query(
      `SELECT t.id FROM users u JOIN tenants t ON t.id::text = u.tenant_id WHERE u.id = $1`,
      [userId],
    )) as { id: string }[];
    return row?.id ?? null;
  }
}
