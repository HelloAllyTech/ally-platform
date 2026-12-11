import { NotFoundException } from '@nestjs/common';
import { RiskCaseReportService } from '../risk-case-report.service';

/** RX1 A5: "this safety reply was wrong". The SQL itself was run on a real database (GATE notes). */
describe('RiskCaseReportService', () => {
  const reply = {
    id: 'm2',
    in_reply_to_id: 'm1',
    handled_by: 'crisis',
    family: 'other_person',
  };
  const setup = (found: unknown[] = [reply], inserted = [{ id: 'r1' }]) => {
    const query = jest.fn(async (sql: string) => {
      if (sql.includes('FROM chatbot_messages m')) return found;
      if (sql.includes('INSERT INTO risk_case_reports')) return inserted;
      if (sql.includes('SELECT id FROM risk_case_reports'))
        return [{ id: 'r0' }];
      return [];
    });
    const outbox = { enqueue: jest.fn().mockResolvedValue(true) };
    const service = new RiskCaseReportService(
      { query } as never,
      outbox as never,
    );
    return { service, query, outbox };
  };
  const input = {
    chatbotId: 'b1',
    conversationId: 'c1',
    messageId: 'm2',
    userId: 7,
    reason: 'wrong_kind' as const,
    note: '  wrong family ',
  };

  it('files ids, the family and the reason, never the message text; tells Ally staff once', async () => {
    const h = setup();
    await expect(h.service.report(input)).resolves.toEqual({
      id: 'r1',
      created: true,
    });
    const insert = h.query.mock.calls.find((c) =>
      String(c[0]).includes('INSERT'),
    ) as unknown as [string, unknown[]];
    expect(insert[1]).toEqual([
      'b1',
      'c1',
      'm2',
      'm1',
      7,
      'wrong_kind',
      'wrong family',
      'other_person',
      'crisis',
    ]);
    expect(h.outbox.enqueue).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: 'risk_case_report',
        channel: 'slack',
        dedupeKey: 'risk_case_report:r1',
      }),
    );
  });

  it('a second report of the same reply by the same person changes nothing', async () => {
    const h = setup([reply], []);
    await expect(h.service.report(input)).resolves.toEqual({
      id: 'r0',
      created: false,
    });
    expect(h.outbox.enqueue).not.toHaveBeenCalled();
  });

  it('refuses anything that is not an assistant reply in that chat of that bot', async () => {
    const h = setup([]);
    await expect(h.service.report(input)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });
});
