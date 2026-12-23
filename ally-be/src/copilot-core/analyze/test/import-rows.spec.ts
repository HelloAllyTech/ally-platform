import { CopilotEvalListRows } from 'src/assistant-copilot/eval/sandbox/copilot-eval-list-rows';
import { CopilotEvalLists } from 'src/assistant-copilot/eval/sandbox/copilot-eval-lists';
import type { CopilotEvalList } from 'src/assistant-copilot/eval/type/copilot-eval.type';
import type { CopilotCoreDeps } from '../../gateway/copilot-deps';
import { SCREEN_TOOLS } from '../../gateway/screen-tools/screen-cards';
import { AnalysisChartStore } from '../analysis-charts';
import { AnalyzeService } from '../analyze.service';
import { CopilotUploads, readSheet, uploadColumnKind } from '../uploads';

/** AF3-X step 5: a spreadsheet, read and masked, becomes one card through AF2's list add. */
describe('AF3 spreadsheet import', () => {
  it('reads CSV and TSV, names columns, and refuses what it cannot read', () => {
    const csv = readSheet(
      'Health camps (Jan).csv',
      Buffer.from(
        '\uFEFFName,Starts at,Seats\nKothrud camp,2027-01-10 10:00,30\n',
      ),
    );
    expect(csv).toMatchObject({
      name: 'upload_health_camps_jan',
      columns: [
        { key: 'name', kind: 'name' },
        { key: 'starts_at', kind: 'keep' },
        { key: 'seats', kind: 'keep' },
      ],
      rows: [
        { name: 'Kothrud camp', starts_at: '2027-01-10 10:00', seats: '30' },
      ],
    });
    const tsv = readSheet('a.tsv', Buffer.from('day\ttime\nMon\t10:00\n'));
    expect((tsv as any).rows).toEqual([{ day: 'Mon', time: '10:00' }]);
    expect(readSheet('a.xlsx', Buffer.from('x'))).toMatchObject({
      refused: expect.stringContaining('CSV'),
    });
    expect(readSheet('a.csv', Buffer.from('only,a,header\n'))).toMatchObject({
      refused: expect.any(String),
    });
  });

  it('masks a column by its header or by long free text', () => {
    expect(uploadColumnKind('Mobile No', [])).toBe('phone');
    expect(uploadColumnKind('फ़ोन', [])).toBe('phone');
    expect(uploadColumnKind('E-mail', [])).toBe('email');
    expect(uploadColumnKind('Student name', [])).toBe('name');
    expect(uploadColumnKind('Roll no', [])).toBe('id');
    expect(uploadColumnKind('Notes', ['x'.repeat(80)])).toBe('text');
    expect(uploadColumnKind('Venue', ['Hall A'])).toBe('keep');
  });

  it('keeps a person’s spreadsheets apart and masks them before the sandbox', async () => {
    const uploads = new CopilotUploads();
    await uploads.add(
      'bot',
      1,
      'list.csv',
      Buffer.from('Name,Phone\nAsha,9876543210\n'),
    );
    expect(await uploads.list('bot', 2)).toEqual([]);
    const [sheet] = await uploads.list('bot', 1);
    const { payload } = new AnalyzeService(null, 'secret').payloadOf(
      'org',
      'x',
      [sheet],
    );
    const file = payload.files['upload_list.csv'];
    expect(file).not.toContain('Asha');
    expect(file).not.toContain('9876543210');
    expect(file).toMatch(/PERSON_[0-9a-f]{10},PHONE_[0-9a-f]{10}/);
  });

  const LISTS: CopilotEvalList[] = [
    {
      key: 'events',
      name: 'Events',
      fields: [
        { key: 'name', label: 'Name', type: 'text', required: true },
        { key: 'seats', label: 'Seats', type: 'number' },
      ],
    },
    {
      key: 'registrations',
      name: 'Registrations',
      fields: [
        {
          key: 'attendee',
          label: 'Attendee',
          type: 'relation',
          options: { to: 'contact' },
        } as never,
      ],
    },
  ];
  const claims = { chatbotId: 'bot', userId: 1 } as never;
  const deps = (store: AnalysisChartStore) =>
    ({
      lists: new CopilotEvalLists(LISTS, () => undefined),
      listRows: new CopilotEvalListRows(
        LISTS,
        { events: [{ data: { name: 'Old camp' } }] },
        () => undefined,
      ),
      analyze: {
        available: true,
        table: (owner: string, ref: string) => store.table(owner, ref),
      },
    }) as unknown as CopilotCoreDeps;
  const tool = SCREEN_TOOLS.import_rows;

  it('puts the table on one card, with the rows left out and why', async () => {
    const store = new AnalysisChartStore();
    await store.keepTable('bot', 'run:events_in', {
      columns: ['name', 'seats'],
      rows: [
        ['Kothrud camp', 30],
        ['Hadapsar camp', 40],
        [null, 12],
      ],
    });
    const d = deps(store);
    const card = (await tool.propose(d, claims, {
      list: 'Events',
      source: 'run:events_in',
    })) as any;
    expect(card.label).toBe(
      'Add 2 entries to Events from the spreadsheet (1 left out)',
    );
    expect(card.after).toEqual([
      'Hadapsar camp (Seats: 40)',
      'Kothrud camp (Seats: 30)',
      'Old camp',
    ]);
    expect(card.reason).toMatch(/^Row 3: /);
    const wrote = await tool.write(d, claims, card.plan);
    expect(wrote.inverse).toMatchObject({
      tool: 'edit_list_rows',
      args: { op: 'remove' },
    });
    expect((await tool.read(d, claims, card.plan)).shown).toEqual(card.after);
  });

  it('never fills a list of people, and needs a table first', async () => {
    const store = new AnalysisChartStore();
    await store.keepTable('bot', 'run:people', {
      columns: ['attendee'],
      rows: [['Asha']],
    });
    const d = deps(store);
    expect(
      await tool.propose(d, claims, {
        list: 'Registrations',
        source: 'run:people',
      }),
    ).toMatchObject({
      code: 'refused',
      refused: expect.stringContaining('Import'),
    });
    expect(
      await tool.propose(d, claims, { list: 'Events', source: 'run:none' }),
    ).toMatchObject({
      code: 'gone',
    });
  });
});

describe('AF3 import: a time with no offset', () => {
  it('is a wall time in the list’s zone; one with an offset is left alone', () => {
    const { zonedRow } = jest.requireActual(
      '../../gateway/screen-tools/row-tools',
    );
    const list = {
      time_zone: 'Asia/Kolkata',
      fields: [{ key: 'starts_at', type: 'datetime' }],
    };
    expect(zonedRow(list, { starts_at: '2027-01-16 10:00' })).toEqual({
      starts_at: '2027-01-16T10:00:00+05:30',
    });
    expect(zonedRow(list, { starts_at: '2027-01-16T10:00:00' })).toEqual({
      starts_at: '2027-01-16T10:00:00+05:30',
    });
    expect(zonedRow(list, { starts_at: '2027-01-16T10:00:00Z' })).toEqual({
      starts_at: '2027-01-16T10:00:00Z',
    });
  });
});
