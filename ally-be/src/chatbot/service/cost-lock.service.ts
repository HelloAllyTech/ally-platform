import { ForbiddenException, Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { can } from '../access/chatbot-roles';
import { ChatbotCapability, ChatbotMemberRole } from '../enum/chatbot.enum';

/**
 * The Author's lock on cost-affecting settings (assistant book plan, story X2): while an Author
 * has it on, only Authors (Owners) change the AI model, how much knowledge it reads per answer,
 * the chat page limits and the per-person spending limits.
 *
 * P4 enforced it inside the copilot's config registry. P6 enforces it on the routes the form uses
 * too (`PATCH chatbots/:id` for the model, `PUT chatbots/:id/settings` for retrieval,
 * `PATCH chatbots/:id/home` for page limits), so a hand edit cannot go round it. Per-person
 * spending limits are Author-only already.
 *
 * Reads `assistant_copilot_sessions` with plain SQL so the chatbot module needs nothing from the
 * assistant-copilot module (which imports this one). No session row means no lock.
 */
@Injectable()
export class CostLockService {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  /** The settings the lock covers, by their config-registry name. */
  static readonly FIELDS = [
    'model',
    'retrieval',
    'pageLimits',
    'userLimits',
  ] as const;

  async isLocked(chatbotId: string): Promise<boolean> {
    try {
      const rows: { costLocked: boolean }[] = await this.dataSource.query(
        `SELECT "costLocked" FROM assistant_copilot_sessions WHERE "chatbotId" = $1`,
        [chatbotId],
      );
      return Boolean(rows[0]?.costLocked);
    } catch {
      // The table arrives with the copilot's migration; before it, nothing can be locked.
      return false;
    }
  }

  /**
   * Refuse (403 `cost_locked`) when any of `fields` is a cost setting, the Author has locked them,
   * and the caller is not an Author. `roles` are the caller's roles on this assistant.
   */
  async assertMayChange(
    chatbotId: string,
    roles: ChatbotMemberRole[],
    fields: string[],
  ): Promise<void> {
    const covered = fields.filter((f) =>
      (CostLockService.FIELDS as readonly string[]).includes(f),
    );
    if (!covered.length) return;
    if (can(roles, ChatbotCapability.MANAGE_PEOPLE)) return;
    if (!(await this.isLocked(chatbotId))) return;
    throw new ForbiddenException({
      errorCode: 'cost_locked',
      message:
        'An Author has locked the cost settings. Ask them to change this.',
      details: { fields: covered },
    });
  }
}

/** Two values compared the way a form resends them (key order ignored). */
export function sameSetting(a: unknown, b: unknown): boolean {
  return stable(a ?? null) === stable(b ?? null);
}

function stable(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stable).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.keys(value as Record<string, unknown>)
      .sort()
      .filter((k) => (value as Record<string, unknown>)[k] !== undefined)
      .map(
        (k) =>
          `${JSON.stringify(k)}:${stable((value as Record<string, unknown>)[k])}`,
      )
      .join(',')}}`;
  }
  return JSON.stringify(value);
}
