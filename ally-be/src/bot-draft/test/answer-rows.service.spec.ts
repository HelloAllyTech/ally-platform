import { ListFieldType } from '../../chatbot/enum/list.enum';
import { AnswerRowsService, valuesFor } from '../home/answer-rows.service';

/** UX2 (§3, P5): an answer turned into entries, checked against the list, confirmed first. */
const SHIFTS = {
  key: 'volunteer_shifts',
  name: 'Volunteer shifts',
  fields: [
    {
      key: 'name',
      label: 'Name',
      type: ListFieldType.TEXT,
      options: {},
      archived_at: null,
    },
    {
      key: 'starts_at',
      label: 'Time',
      type: ListFieldType.DATETIME,
      options: {},
      archived_at: null,
    },
    {
      key: 'place',
      label: 'Place',
      type: ListFieldType.TEXT,
      options: {},
      archived_at: null,
    },
    {
      key: 'places',
      label: 'Places',
      type: ListFieldType.NUMBER,
      options: {},
      archived_at: null,
    },
  ],
};

const MEERA =
  'Tue Thu Sat mornings at the desk, kitchen every day 10:30 to 2:30, pickups on weekends';

function setup(
  aiRows: unknown[],
  refuse: (values: Record<string, unknown>) => boolean = () => false,
) {
  const query = jest
    .fn()
    .mockResolvedValue([
      { template_id: 'supporters', setup_answers: { shifts: MEERA } },
    ]);
  const manager = { query: jest.fn() };
  const dataSource = {
    query,
    getRepository: () => ({
      findOneOrFail: jest.fn().mockResolvedValue({ id: 'bot-1' }),
    }),
    transaction: jest.fn(async (work: (m: unknown) => Promise<void>) =>
      work(manager),
    ),
  };
  const ai = {
    builderRows: jest.fn().mockResolvedValue({ rows: aiRows, leftover: '' }),
  };
  const registry = {
    byId: jest.fn().mockResolvedValue({
      template: {
        setup: [
          {
            key: 'shifts',
            ask: 'Do you have volunteer shifts coming up?',
            kind: 'long_text',
            fills: [{ to: 'fact' }],
            rows: 'volunteer_shifts',
          },
        ],
      },
    }),
  };
  const definitions = { getList: jest.fn().mockResolvedValue(SHIFTS) };
  const lists = { timeZone: jest.fn().mockResolvedValue('Asia/Kolkata') };
  const records = {
    create: jest.fn(
      async (
        _b: string,
        _l: string,
        _a: unknown,
        values: Record<string, unknown>,
        _opts?: unknown,
      ) => {
        void _opts;
        if (refuse(values)) throw new Error('missing');
        return {};
      },
    ),
  };
  const service = new AnswerRowsService(
    dataSource as never,
    ai as never,
    registry as never,
    definitions as never,
    lists as never,
    records as never,
  );
  return { service, ai, records, manager };
}

describe('AnswerRowsService', () => {
  it('shows the entries the list accepts, in the business zone, saving nothing', async () => {
    const { service, ai, records } = setup(
      [
        {
          values: {
            name: 'Desk',
            starts_at: '2026-12-01 09:00',
            place: 'Desk',
          },
          time_guessed: true,
        },
        {
          values: { name: 'Kitchen', starts_at: '2026-11-30 10:30' },
          time_guessed: false,
        },
        { values: { name: 'Pickups' }, time_guessed: false },
      ],
      (values) => !values.starts_at,
    );
    const preview = await service.preview('bot-1', 'shifts');
    expect(ai.builderRows.mock.calls[0][0]).toMatchObject({
      list_name: 'Volunteer shifts',
      text: MEERA,
      zone: 'Asia/Kolkata',
    });
    expect(preview.rows).toEqual([
      {
        values: {
          name: 'Desk',
          starts_at: '2026-12-01T09:00:00+05:30',
          place: 'Desk',
        },
        timeGuessed: true,
      },
      {
        values: { name: 'Kitchen', starts_at: '2026-11-30T10:30:00+05:30' },
        timeGuessed: false,
      },
    ]);
    expect(preview.refused).toBe(1);
    for (const call of records.create.mock.calls) {
      expect(call[4]).toEqual({ dryRun: true });
    }
  });

  it('keeps the answer as it is when ally-ai is unavailable', async () => {
    const { service, ai } = setup([]);
    ai.builderRows.mockRejectedValueOnce(new Error('down'));
    const preview = await service.preview('bot-1', 'shifts');
    expect(preview).toMatchObject({ rows: [], leftover: MEERA });
  });

  it('adds the confirmed entries in one go and records it on the answer', async () => {
    const { service, records, manager } = setup([]);
    const out = await service.add('bot-1', 'shifts', [
      { name: 'Desk', starts_at: '2026-12-01T09:00:00+05:30' },
      { name: 'Kitchen', starts_at: '2026-11-30T10:30:00+05:30' },
    ]);
    expect(out).toEqual({
      added: 2,
      list: 'volunteer_shifts',
      listName: 'Volunteer shifts',
    });
    expect(records.create).toHaveBeenCalledTimes(2);
    expect(records.create.mock.calls[0][4]).toEqual({ manager });
    expect(manager.query.mock.calls[0][1]).toEqual(['bot-1', 'shifts', 2]);
  });

  it('refuses a question that can’t become entries', async () => {
    const { service } = setup([]);
    await expect(service.preview('bot-1', 'tax')).rejects.toThrow();
  });
});

describe('valuesFor', () => {
  it('reads a time in the business zone and a number as a number', () => {
    expect(
      valuesFor(
        SHIFTS as never,
        { starts_at: '2026-12-01 09:00', places: '10', colour: 'red' },
        'Asia/Kolkata',
      ),
    ).toEqual({ starts_at: '2026-12-01T09:00:00+05:30', places: 10 });
  });
});
