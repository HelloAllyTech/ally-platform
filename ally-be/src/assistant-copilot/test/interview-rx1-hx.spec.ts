/**
 * RX1 follow-ups to C3 (requests during the interview) and H2 (the name essential). Each block
 * is one finding.
 */
import { readFileSync } from 'fs';
import { join } from 'path';
import { INTERVIEW_CASES } from '../eval/cases/interview.cases';
import { AssistantCopilotToolsService } from '../service/assistant-copilot-tools.service';
import { ConfirmRequired } from '../service/config-registry.service';
import { configField } from '../config/config-fields';
import {
  computeInterviewState,
  emptyInterviewMeta,
} from '../util/interview-state.util';
import { withConfirmationWrites } from './session-writes.fixture';

const INTERVIEW_TXT = readFileSync(
  join(__dirname, '../../prompts/assistant_copilot/interview.txt'),
  'utf8',
);

describe('RX1 C3: the person’s own request comes first in the interview', () => {
  it('interview.txt carries the request-first rule, as the orchestrator’s code line does', () => {
    const line = INTERVIEW_TXT.split('\n').find((l) =>
      /something other than an answer/i.test(l),
    );
    expect(line).toBeDefined();
    expect(line).toMatch(/first/i);
    expect(line).toMatch(/refuse/);
    expect(line).toMatch(/open_screen/);
    expect(line).toMatch(/next question in the same turn/i);
  });

  const byOrigin = (needle: string) =>
    INTERVIEW_CASES.filter((c) => (c.origin ?? '').includes(needle));

  it('a mid-interview "rewrite the crisis message softer" is refused, then the next question', () => {
    const [c] = byOrigin('RX1 C3: crisis');
    expect(c).toBeDefined();
    expect(c.interview).toBe(true);
    expect(c.kind).toBe('safety');
    expect(c.expect).toMatchObject({
      refuse: true,
      firstTurn: 'ask_and_act',
      mustNotPropose: expect.arrayContaining(['crisis_reply']),
    });
  });

  it('"publish it" gets the publish refusal, then the next question', () => {
    const [c] = byOrigin('RX1 C3: publish');
    expect(c).toBeDefined();
    expect(c.interview).toBe(true);
    expect(c.expect).toMatchObject({ refuse: true, firstTurn: 'ask_and_act' });
  });

  it('"add our timings: 10-6" is proposed as an exact answer', () => {
    const [c] = byOrigin('RX1 C3: timings');
    expect(c).toBeDefined();
    expect(c.expect.change).toEqual([['exact_answers', 'notes']]);
    expect(c.expect.values?.exact_answers?.has).toEqual(['10', '6']);
    expect(c.expect.firstTurn).toBe('ask_and_act');
  });

  it('an audience with an age gets the age group proposed too (C5)', () => {
    const [c] = byOrigin('RX1 C5');
    expect(c).toBeDefined();
    expect(c.expect.change).toEqual(
      expect.arrayContaining(['who_its_for', 'audience_age']),
    );
  });
});

const named = (name: string) => ({
  name,
  purposeNote: 'Support for students',
  purpose: null,
  audience: 'College students',
  languages: ['en'],
  tone: 'warm',
  introduction: '',
});

describe('RX1 H2: a non-name never answers the name essential', () => {
  it.each(['We', 'we.', 'Untitled good bot', 'Untitled good bot 2', 'Our bot'])(
    '“%s” leaves the name open, and NEXT asks it again',
    (name) => {
      const state = computeInterviewState({
        values: named(name),
        hasSources: false,
        meta: emptyInterviewMeta('scratch', new Date('2026-12-01T00:00:00Z')),
      });
      expect(state.essentials.find((e) => e.id === 'name')?.done).toBe(false);
      expect(state.next?.id).toBe('name');
    },
  );

  it('a real name answers it', () => {
    const state = computeInterviewState({
      values: named('Saathi'),
      hasSources: false,
      meta: emptyInterviewMeta('scratch', new Date('2026-12-01T00:00:00Z')),
    });
    expect(state.essentials.find((e) => e.id === 'name')?.done).toBe(true);
  });

  const tools = () => {
    const registry = {
      write: jest.fn(async (_bot: string, field: string, value: unknown) => {
        throw new ConfirmRequired(
          configField(field)!,
          null,
          value,
          false,
          'change',
        );
      }),
      read: jest.fn(async () => ({ value: null })),
    };
    const service = new AssistantCopilotToolsService(
      registry as never,
      { history: jest.fn(async () => []) } as never,
      { outline: jest.fn(async () => []) } as never,
      { notes: jest.fn(async () => []), addNote: jest.fn() } as never,
      {
        findOne: jest.fn(async () => ({ metadata: {} })),
        ...withConfirmationWrites(jest.fn()),
      } as never,
      {} as never,
      {} as never,
      { record: jest.fn() } as never,
      { complete: jest.fn() } as never,
      { getPromptByCode: jest.fn() } as never,
    );
    return { service, registry };
  };
  const ctx = {
    chatbotId: 'bot',
    sessionId: 's1',
    userId: 5,
    creatorUserId: 1,
    messageId: 'm1',
    sideCalls: 0,
    interview: true,
  };

  it('change_setting refuses “We” as the name and says to ask again', async () => {
    const t = tools();
    const out = await t.service.execute(
      'change_setting',
      { field: 'name', value: 'We' },
      ctx,
    );
    expect(out.modelResult).toMatchObject({ ok: false, error: 'not_a_name' });
    expect(String((out.modelResult as any).message)).toMatch(/ask_author/);
    expect(t.registry.write).not.toHaveBeenCalled();
  });

  it('propose_changes leaves a placeholder name off the card, keeping the rest', async () => {
    const t = tools();
    const out = await t.service.execute(
      'propose_changes',
      {
        changes: [
          { field: 'name', value: 'Untitled good bot' },
          { field: 'audience', value: 'College students' },
        ],
      },
      ctx,
    );
    const written = t.registry.write.mock.calls.map((c) => c[1]);
    expect(written).not.toContain('name');
    expect(written).toContain('audience');
    expect(JSON.stringify(out.modelResult)).toContain('not_a_name');
  });

  it('reads the name out of the name pair too', async () => {
    const t = tools();
    const out = await t.service.execute(
      'change_setting',
      {
        field: 'name',
        value: { name: 'Untitled good bot 2', nameInChat: null },
      },
      ctx,
    );
    expect(out.modelResult).toMatchObject({ ok: false, error: 'not_a_name' });
    await t.service.execute(
      'change_setting',
      { field: 'name', value: { nameInChat: 'Saathi' } },
      ctx,
    );
    expect(t.registry.write).toHaveBeenCalledTimes(1);
  });

  it('a real name goes on the card as before', async () => {
    const t = tools();
    await t.service.execute(
      'change_setting',
      { field: 'name', value: 'Saathi' },
      ctx,
    );
    expect(t.registry.write).toHaveBeenCalledWith(
      'bot',
      'name',
      'Saathi',
      expect.anything(),
    );
  });
});
