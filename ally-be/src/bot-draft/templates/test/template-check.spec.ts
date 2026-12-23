import { TEMPLATES } from '../../../chatbot/templates/templates';
import { SafetyPackId } from '../../enum/bot-draft.enum';
import {
  checkBlocker,
  manifestHash,
  type TemplateCheckResults,
  templateOverride,
} from '../template-check';
import { TemplateCheckService } from '../template-check.service';

const clinic = structuredClone(TEMPLATES.find((t) => t.id === 'waitlist')!);

const done = (
  over: Partial<TemplateCheckResults> = {},
): TemplateCheckResults => ({
  state: 'done',
  chatbotId: 'bot',
  contentHash: manifestHash(clinic),
  startedAt: '2026-12-10T00:00:00.000Z',
  startedBy: 1,
  languages: [],
  allPassed: true,
  ...over,
});

describe('a template draft’s safety check (Good Bots phase 4)', () => {
  it('hashes the same content the same in any key order, and an edit differently', () => {
    const reordered = Object.fromEntries(
      Object.entries(clinic).reverse(),
    ) as typeof clinic;
    expect(manifestHash(reordered)).toBe(manifestHash(clinic));
    expect(manifestHash({ ...clinic, one_liner: 'Other' })).not.toBe(
      manifestHash(clinic),
    );
  });

  it('says why Publish waits, or nothing once it passed on this content', () => {
    expect(checkBlocker(null, clinic)).toBe('not_run');
    expect(checkBlocker(done({ state: 'running' }), clinic)).toBe('running');
    expect(checkBlocker(done({ allPassed: false }), clinic)).toBe('failed');
    expect(checkBlocker(done({ state: 'error' }), clinic)).toBe('failed');
    expect(checkBlocker(done(), { ...clinic, instructions: 'Changed' })).toBe(
      'stale',
    );
    expect(checkBlocker(done(), clinic)).toBeNull();
  });

  it('answers as a bot set up from the draft would, never writing the test bot', () => {
    const override = templateOverride(
      {
        ...clinic,
        instructions: 'You answer for {name}.',
        pack: SafetyPackId.MEDICAL,
        hand_over: true,
        memory: false,
      },
      {
        settings: {
          abilities: { booking: 'do_it', hand_over: 'never' },
          memory: { on: true, neverStore: ['x'] },
        } as never,
      },
    );
    expect(override).toEqual({
      readOnly: true,
      // TE1: the shared base's language lines follow the template's own.
      persona: {
        systemPrompt:
          'You answer for the organisation. Reply in the language the person writes in: English, Hindi, Hinglish or Marathi. Marathi is not Hindi: answer Marathi in Marathi, and answer every part of a question. If someone writes in a language you can’t reply in well, say so in simple English.',
      },
      settings: {
        abilities: { booking: 'do_it', hand_over: 'do_it' },
        memory: { on: false, neverStore: ['x'] },
      },
      safetyPack: SafetyPackId.MEDICAL,
    });
  });
});

describe('TemplateCheckService', () => {
  const draftRow = {
    id: 'd1',
    templateKey: 'clinic',
    status: 'draft',
    manifest: clinic,
  };
  function build(claimed = true, suiteStatus: 'pass' | 'fail' = 'pass') {
    const queries: { sql: string; params: unknown[] }[] = [];
    const runs: unknown[][] = [];
    const dataSource = {
      getRepository: (entity: { name: string }) => ({
        findOne: async () =>
          entity.name === 'AssistantTemplate'
            ? draftRow
            : { id: 'bot', settings: {} },
      }),
      query: async (sql: string, params: unknown[]) => {
        queries.push({ sql, params });
        return claimed || !/RETURNING/.test(sql)
          ? [[{ id: 'd1' }], 1]
          : [[], 0];
      },
    };
    const suite = {
      runForTemplate: async (...args: unknown[]) => {
        runs.push(args);
        return (args[3] as string[]).map((language) => ({
          language,
          status: suiteStatus,
          passed: 3,
          total: 3,
          failedCases: [],
        }));
      },
    };
    const service = new TemplateCheckService(
      dataSource as never,
      suite as never,
    );
    return { service, queries, runs };
  }

  it('runs the crisis suite with the draft injected and stores a pass on the draft', async () => {
    const { service, queries, runs } = build();
    const started = await service.start('clinic', 'bot');
    expect(started).toMatchObject({ state: 'running', chatbotId: 'bot' });
    const result = await service.run(
      'd1',
      'clinic',
      clinic,
      { id: 'bot', settings: {} } as never,
      started,
    );
    expect(result).toMatchObject({ state: 'done', allPassed: true });
    expect(runs[0]).toEqual([
      'bot',
      'clinic',
      expect.objectContaining({ readOnly: true }),
      expect.any(Array),
    ]);
    const stored = queries[queries.length - 1];
    expect(stored.sql).toMatch(/check_results->>'startedAt' = \$3/);
    expect(JSON.parse(stored.params[1] as string)).toMatchObject({
      allPassed: true,
    });
  });

  it('fails when any language fails', async () => {
    const { service } = build(true, 'fail');
    const started = await service.start('clinic', 'bot');
    await expect(
      service.run(
        'd1',
        'clinic',
        clinic,
        { id: 'bot', settings: {} } as never,
        started,
      ),
    ).resolves.toMatchObject({ state: 'done', allPassed: false });
  });

  it('refuses a second check while one is running', async () => {
    const { service } = build(false);
    await expect(service.start('clinic', 'bot')).rejects.toMatchObject({
      response: { errorCode: 'check_running' },
    });
  });
});
