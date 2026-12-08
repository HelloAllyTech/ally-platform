import { SessionResultsService, stepLabel } from '../session-results.service';
import {
  alwaysReadIds,
  alwaysReadProblem,
  ALWAYS_READ_MAX_CHARS,
  pinnedFrom,
} from '../always-read';
import {
  minorsSessionOnly,
  takesContactDetails,
  withoutContactTools,
} from '../session-minors';
import {
  normaliseSessionSettings,
  notOwnDocuments,
  sessionSettingsRefusal,
} from '../session-settings';
import { sampleScript } from './session-fixtures';
import type { ListToolDefinition } from '../../agent-tools/list-tools';

describe('session settings (SS1 S1, S4)', () => {
  it('refuses a new session or always-read list while the switch is off', () => {
    expect(
      sessionSettingsRefusal({}, { session: sampleScript() }, false)?.errorCode,
    ).toBe('sessions_unavailable');
    expect(
      sessionSettingsRefusal({}, { alwaysRead: ['d1'] }, false)?.errorCode,
    ).toBe('sessions_unavailable');
  });

  it('lets a screen send a stored value back after the switch is turned off', () => {
    const stored = { session: sampleScript(), alwaysRead: ['d1'] };
    expect(sessionSettingsRefusal(stored, { ...stored }, false)).toBeNull();
  });

  it('refuses a session with problems, naming the first', () => {
    const refusal = sessionSettingsRefusal(
      {},
      { session: { ...sampleScript(), steps: [] } },
      true,
    );
    expect(refusal?.errorCode).toBe('session_invalid');
    expect((refusal?.details.problems as unknown[]).length).toBeGreaterThan(0);
  });

  it('accepts a valid session and up to three documents', () => {
    expect(
      sessionSettingsRefusal(
        {},
        { session: sampleScript(), alwaysRead: ['a', 'b', 'c'] },
        true,
      ),
    ).toBeNull();
    expect(alwaysReadProblem(['a', 'b', 'c', 'd'])).toMatch(/Up to 3/);
    expect(alwaysReadProblem('a')).toMatch(/list of document ids/);
  });

  it('stores clean values', () => {
    const out = normaliseSessionSettings({
      session: { ...sampleScript(), title: '  Spaced  ' },
      alwaysRead: ['a', 'a', ' b '],
    });
    expect(out.session?.title).toBe('Spaced');
    expect(out.alwaysRead).toEqual(['a', 'b']);
    expect(alwaysReadIds(['a', 'b', 'c', 'd'])).toEqual(['a', 'b', 'c']);
    expect(notOwnDocuments(['a', 'x'], ['a'])).toEqual(['x']);
  });
});

describe('always-read passages (SS1 S1)', () => {
  const row = (document_id: string, chunk_index: number, text: string) => ({
    id: `${document_id}-${chunk_index}`,
    document_id,
    chunk_index,
    text,
    title: `Doc ${document_id}`,
  });

  it("keeps the owner's document order, then chunk order", () => {
    const passages = pinnedFrom(
      ['b', 'a'],
      [row('a', 0, 'A0'), row('b', 1, 'B1'), row('b', 0, 'B0')],
    );
    expect(passages.map((p) => p.chunk_id)).toEqual(['b-0', 'b-1', 'a-0']);
    expect(passages[0]).toEqual({
      chunk_id: 'b-0',
      document_id: 'b',
      document_title: 'Doc b',
      chunk_index: 0,
      text: 'B0',
    });
  });

  it('stops at 6,000 characters', () => {
    const big = 'x'.repeat(ALWAYS_READ_MAX_CHARS - 10);
    const passages = pinnedFrom(
      ['a'],
      [row('a', 0, big), row('a', 1, 'more than ten chars')],
    );
    expect(passages).toHaveLength(1);
  });
});

describe('under-18 session assistants (SS1 S7)', () => {
  const def = (extra: Partial<ListToolDefinition>): ListToolDefinition =>
    ({
      name: 'create_x',
      description: '',
      kind: 'create',
      input_schema: { type: 'object', properties: {} },
      ...extra,
    }) as ListToolDefinition;

  it('applies only to session assistants that include minors, with the switch on', () => {
    expect(
      minorsSessionOnly('session', { audienceAge: 'includes_minors' }, true),
    ).toBe(true);
    expect(
      minorsSessionOnly('session', { audienceAge: 'includes_minors' }, false),
    ).toBe(false);
    expect(
      minorsSessionOnly('answer', { audienceAge: 'includes_minors' }, true),
    ).toBe(false);
    expect(minorsSessionOnly('session', { audienceAge: 'adults' }, true)).toBe(
      false,
    );
  });

  it('drops every create that takes contact details, and keeps the rest', () => {
    const phone = def({
      name: 'create_callbacks',
      input_schema: {
        type: 'object',
        properties: { phone: { type: 'string' } } as never,
      },
    });
    const details = def({ name: 'create_leads', takes_details: true });
    const find = def({ name: 'find_slots', kind: 'find' as never });
    const plain = def({
      name: 'create_notes',
      input_schema: {
        type: 'object',
        properties: { topic: { type: 'string' } } as never,
      },
    });
    expect(takesContactDetails(phone)).toBe(true);
    expect(
      withoutContactTools([phone, details, find, plain]).map((d) => d.name),
    ).toEqual(['find_slots', 'create_notes']);
  });
});

describe('session results on the Scorecard (SS1 S9)', () => {
  const build = (on: boolean, rows: unknown[] = []) => {
    const queries: string[] = [];
    const db = {
      query: jest.fn(async (sql: string) => {
        queries.push(sql);
        return rows;
      }),
    };
    const config = {
      get: (key: string) =>
        key === 'ASSISTANT_SESSION_RESULTS_ENABLED'
          ? on
            ? 'true'
            : 'false'
          : undefined,
    };
    return {
      queries,
      service: new SessionResultsService(db as never, config as never),
    };
  };
  const bot = {
    id: 'b1',
    purpose: 'session',
    settings: { session: sampleScript() },
  };

  it('reads nothing for another kind of assistant, or with results off', async () => {
    const off = build(false);
    expect(await off.service.forScorecard(bot)).toEqual({ available: false });
    const other = build(true);
    expect(
      await other.service.forScorecard({ ...bot, purpose: 'answer' }),
    ).toEqual({ available: false });
    expect(await other.service.forScorecard({ ...bot, settings: {} })).toEqual({
      available: false,
    });
    expect([...off.queries, ...other.queries]).toEqual([]);
  });

  it('lists the waiting steps in order with short labels, and hides under 10 sessions', async () => {
    const { service } = build(true, [
      { metric: 'started', bucket: '', count: '4' },
    ]);
    const block = await service.forScorecard(bot);
    if (!block.available) throw new Error('not available');
    expect(block.steps.map((s) => s.id)).toEqual([
      'before',
      'hard',
      'plan',
      'after',
      'safety',
    ]);
    expect(block.results).toMatchObject({ hidden: true, started: 4 });
    expect(stepLabel('x'.repeat(80))).toHaveLength(60);
    expect(stepLabel('First line\nsecond')).toBe('First line');
  });
});
