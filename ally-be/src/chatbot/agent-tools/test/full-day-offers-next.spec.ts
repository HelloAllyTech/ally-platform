import { ListFieldType } from '../../enum/list.enum';
import type { ListDefinitionView } from '../../lists/list-definitions.service';
import type { ListQuery, ListRecordView } from '../../lists/list-types';
import { datedField, ListToolsService } from '../list-tools.service';

/**
 * FX20 J (T20-16): a full day offers the nearest days with places. The farmers' bot books into
 * "Claim-help days", a list dated by a date with no time; the nearest-free search took only a
 * date-and-time field, so a full day was refused with "can't book it from here right now" and no
 * other day.
 */
const days = {
  key: 'claim_help_days',
  name: 'Claim-help days',
  agent_read: true,
  settings: { title_field: 'office' },
  fields: [
    {
      key: 'office',
      label: 'Office',
      type: ListFieldType.TEXT,
      agent_read: true,
    },
    { key: 'date', label: 'Date', type: ListFieldType.DATE, agent_read: true },
  ],
} as unknown as ListDefinitionView;

const bookings = {
  key: 'claim_help_bookings',
  name: 'Claim-help bookings',
  agent_read: true,
  agent_write: true,
  settings: { title_field: 'day', person_field: 'contact' },
  fields: [
    {
      key: 'day',
      label: 'Day',
      type: ListFieldType.RELATION,
      options: { to: 'claim_help_days' },
      agent_read: true,
      agent_write: true,
    },
  ],
} as unknown as ListDefinitionView;

const day = (id: string, date: string): ListRecordView =>
  ({
    id,
    title: `${date}, Niphad`,
    data: { office: 'Niphad', date },
    display: { office: 'Niphad', date },
  }) as unknown as ListRecordView;

describe('a full day offers the nearest days with places (FX20 J)', () => {
  it('a list of days is dated by its date', () => {
    expect(datedField(days)?.key).toBe('date');
  });

  it('searches the days around the full one, by date, and offers the free ones', async () => {
    const full = day('d1', '2027-01-12');
    const queries: ListQuery[] = [];
    const records = {
      get: jest.fn(async () => full),
      query: jest.fn(
        async (_bot: string, _list: string, _a: unknown, q: ListQuery) => {
          queries.push(q);
          return {
            records: [full, day('d2', '2027-01-15'), day('d3', '2027-01-19')],
            total: 3,
          };
        },
      ),
      bookedOf: jest.fn(
        async () =>
          new Map([
            ['d1', { booked: 6, max: 6, capacity: true }],
            ['d2', { booked: 6, max: 6, capacity: true }],
            ['d3', { booked: 2, max: 6, capacity: true }],
          ]),
      ),
    };
    const service = new ListToolsService(
      {} as never,
      {} as never,
      records as never,
    );
    const nearby = await (
      service as unknown as {
        nearbyFree: (...args: unknown[]) => Promise<{
          list: ListDefinitionView;
          records: ListRecordView[];
        } | null>;
      }
    ).nearbyFree(
      { chatbotId: 'bot', conversationId: 'c', runId: 'r', contactId: 'p' },
      bookings,
      [bookings, days],
      { day: 'd1' },
      new Set<string>(),
    );
    // Searched by days: date bounds, never instants a date field can't be compared with.
    const bounds = (queries[0].filters ?? []).filter((f) => f.field === 'date');
    expect(bounds.map((f) => f.op).sort()).toEqual(['from', 'to']);
    for (const f of bounds)
      expect(String(f.value)).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    // The full day and the other full one are not offered; the next day with places is.
    expect(nearby?.list.key).toBe('claim_help_days');
    expect(nearby?.records.map((r) => r.id)).toEqual(['d3']);
  });
});
