import { HandoverService } from '../../handover/handover.service';
import { ConversationStatus } from '../../enum/conversation.enum';
import {
  ConversationService,
  VISITOR_LEFT_AT,
} from '../../service/conversation.service';
import { InboxService } from '../inbox.service';

jest.mock('src/common/execution/execution-manager', () => ({
  ExecutionManager: { getUserId: () => 7, getExecutionId: () => undefined },
}));

/**
 * FX21 TA-7 (AF1 full test): a visitor's "New chat" closed conversations still flagged for crisis,
 * and the Inbox's "Waiting for you" counted people while an old crisis preview hid the newest
 * hand-over. The real behaviour runs in the Postgres specs (`bot-page.pg.spec.ts`,
 * `inbox.pg.spec.ts`); these pin the SQL that carries it, without a database.
 */
describe('FX21 TA-7: a flagged chat stays open; the inbox counts chats', () => {
  /** A query builder that records its conditions. */
  function builder(conditions: string[]) {
    const qb = {
      where: (sql: string) => (conditions.push(sql), qb),
      andWhere: (sql: string) => (conditions.push(sql), qb),
      orderBy: () => qb,
      getOne: jest.fn().mockResolvedValue(null),
    };
    return qb;
  }

  function conversations(answer: unknown = [[{ status: 'open' }], 1]) {
    const conditions: string[] = [];
    const query = jest.fn().mockResolvedValue(answer);
    const repo = {
      createQueryBuilder: () => builder(conditions),
      save: jest.fn(async (row: unknown) => ({
        id: 'new',
        ...(row as object),
      })),
      create: jest.fn((row: unknown) => row),
      update: jest.fn(),
    };
    const service = new ConversationService(
      { query } as never,
      repo as never,
      {} as never,
    );
    return { service, query, conditions };
  }

  describe('New chat', () => {
    it('keeps a chat waiting for or held by a person open, and marks it left', async () => {
      const h = conversations([[{ status: 'open' }], 1]);
      await expect(h.service.leaveForNewChat('conv-1')).resolves.toBe(
        'set_aside',
      );
      const [sql, params] = h.query.mock.calls[0] as [string, unknown[]];
      expect(sql).toMatch(
        /CASE WHEN \(needs_person_since IS NOT NULL OR handled_by_user_id IS NOT NULL\) THEN status ELSE \$2 END/,
      );
      expect(sql).toContain(`jsonb_build_object('${VISITOR_LEFT_AT}', now())`);
      expect(params).toEqual(['conv-1', ConversationStatus.CLOSED]);
    });

    it('closes any other chat, as before', async () => {
      const h = conversations([[{ status: 'closed' }], 1]);
      await expect(h.service.leaveForNewChat('conv-1')).resolves.toBe('closed');
    });

    it('leaves the crisis record alone (reason, holder, risk state, alert times)', async () => {
      const h = conversations();
      await h.service.leaveForNewChat('conv-1');
      const [sql] = h.query.mock.calls[0] as [string];
      const set = sql.slice(sql.indexOf('SET'), sql.indexOf('WHERE'));
      for (const column of [
        'needs_person_reason =',
        'needs_person_since =',
        'handled_by_user_id =',
        'risk_state',
        'safety_at',
        'safety_first_at',
        'safety_taken_at',
        'alerted',
      ]) {
        expect(set).not.toContain(column);
      }
    });

    it("the visitor's next message never reopens a chat they left", async () => {
      const h = conversations();
      await h.service.openConversation('bot-1', 'contact-1', 'web' as never, {
        idleWindowMinutes: 60,
      });
      await h.service.currentConversation(
        'bot-1',
        'contact-1',
        'web' as never,
        60,
      );
      const excluded = `(c.metadata->>'${VISITOR_LEFT_AT}') IS NULL`;
      expect(h.conditions.filter((c) => c === excluded)).toHaveLength(2);
    });
  });

  describe('the team hands it back', () => {
    it('closes a chat the visitor already left; any other stays open', async () => {
      const query = jest.fn().mockResolvedValue([[{ id: 'conv-1' }], 1]);
      const handover = new HandoverService(
        { query } as never,
        {} as never,
        { publishInbox: jest.fn(), publishVisitor: jest.fn() } as never,
        {} as never,
        {} as never,
        {} as never,
        {} as never,
      );
      await handover.handBack('bot-1', 'conv-1', 7);
      const [sql] = query.mock.calls[0] as [string];
      expect(sql).toContain(
        `status = CASE WHEN (metadata->>'${VISITOR_LEFT_AT}') IS NOT NULL`,
      );
      expect(sql).toContain(
        `THEN '${ConversationStatus.CLOSED}' ELSE status END`,
      );
    });
  });

  describe('the Inbox', () => {
    function inbox() {
      const query = jest.fn().mockResolvedValue([]);
      const service = new InboxService(
        { query } as never,
        {
          accessibleChatbotIds: jest.fn().mockResolvedValue(['bot-1']),
        } as never,
      );
      return { service, query };
    }

    it('"Waiting for you" lists each chat that waits, so it agrees with its count', async () => {
      const h = inbox();
      await h.service.list({ view: 'needs_person' });
      const [sql] = h.query.mock.calls[0] as [string];
      expect(sql).toMatch(/ROW_NUMBER\(\) OVER \(\s*PARTITION BY c\.id\s/);

      await h.service.counts();
      const people = h.query.mock.calls.find(([s]) =>
        String(s).includes('AS "needsPerson"'),
      )![0] as string;
      expect(people).toMatch(
        /COUNT\(\*\) FILTER \(\s*WHERE c\.needs_person_since IS NOT NULL\s+AND c\.handled_by_user_id IS NULL\) AS "needsPerson"/,
      );
    });

    it('All keeps one row per person, showing their newest chat that waits, not an old crisis', async () => {
      const h = inbox();
      await h.service.list();
      const [sql] = h.query.mock.calls[0] as [string];
      expect(sql).toMatch(
        /PARTITION BY COALESCE\(c\.contact_id, c\.id\)\s+ORDER BY \(c\.needs_person_since IS NOT NULL AND c\.handled_by_user_id IS NULL\) DESC/,
      );
      const order = sql.slice(
        sql.indexOf('ROW_NUMBER()'),
        sql.indexOf('AS pick'),
      );
      expect(order.indexOf('needs_person_since END DESC')).toBeLessThan(
        order.indexOf('c.safety_at IS NOT NULL'),
      );
    });
  });
});
