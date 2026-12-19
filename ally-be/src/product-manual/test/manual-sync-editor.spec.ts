import {
  ManualSyncEditorService,
  parseTriage,
} from '../service/manual-sync-editor.service';
import { ManualSyncEditorTools } from '../service/manual-sync-editor.tools';
import { ManualRunLedger } from '../service/manual-run-ledger';
import { buildDiffText, quoteInDiff } from '../util/manual-sync-diff.util';

const DIFF = buildDiffText(
  [
    {
      path: 'ally-web/apps/ally-admin-dashboard/src/pages/Lab.tsx',
      patch:
        '@@\n-  label="Start"\n+  label="Begin a roleplay"\n+  showTimer={true}',
    },
    { path: 'ally-be/src/x/y.service.ts', patch: '+const internalThing = 1;' },
  ],
  10_000,
);
const PAGE = {
  slug: 'running-a-roleplay',
  title: 'Running a roleplay',
  summary: 's',
  surfaces: ['admin'],
  body: 'Press Start to begin.\nA timer is not shown.\nThe session ends when you press End.\nMore text to keep the page above the small-page size.\nAnother line.\nYet another line.\nAnd one more line here.\nFinal line.',
};
function tools(extra: Partial<{ scrub: unknown }> = {}) {
  return new ManualSyncEditorTools(
    {
      getPage: async (slug: string) =>
        slug === PAGE.slug ? (PAGE as never) : null,
      listPages: async () => [
        { slug: PAGE.slug, title: PAGE.title, summary: 's' },
      ],
      scrub: (extra.scrub as never) ?? (() => ({ ok: true as const })),
    },
    DIFF,
  );
}

describe('diff util', () => {
  it('puts user-facing files first and accepts quotes with or without the +/- marker', () => {
    expect(DIFF.indexOf('Lab.tsx')).toBeLessThan(DIFF.indexOf('y.service.ts'));
    expect(quoteInDiff('+  label="Begin a roleplay"', DIFF)).toBe(true);
    expect(quoteInDiff('label="Begin a roleplay"', DIFF)).toBe(true);
    expect(quoteInDiff('label="Something invented here"', DIFF)).toBe(false);
    expect(quoteInDiff('short', DIFF)).toBe(false);
  });
  it('cuts at the limit and says so', () => {
    const big = buildDiffText(
      [
        { path: 'a/b.ts', patch: 'x'.repeat(500) },
        { path: 'c/d.ts', patch: 'y'.repeat(500) },
      ],
      700,
    );
    expect(big).toContain('1 more changed file(s) left out');
  });
});

describe('parseTriage', () => {
  it('reads the verdict, and treats anything unreadable as visible', () => {
    expect(
      parseTriage('{"user_visible": false, "reason": "test only"}'),
    ).toEqual({ userVisible: false, reason: 'test only' });
    expect(
      parseTriage('Sure! {"user_visible": true, "reason": "label"} done')
        .userVisible,
    ).toBe(true);
    expect(parseTriage('no idea').userVisible).toBe(true);
    expect(parseTriage('{"user_visible": "no"}').userVisible).toBe(true);
  });
});

describe('ManualSyncEditorTools', () => {
  const evidence = ['+  label="Begin a roleplay"'];

  it('records a replace backed by real diff lines', async () => {
    const t = tools();
    const out = await t.execute('propose_replace', {
      slug: PAGE.slug,
      old_text: 'Press Start to begin.',
      new_text: 'Press Begin a roleplay to begin.',
      reason: 'label renamed',
      evidence,
    });
    expect(out.ok).toBe(true);
    expect(t.drafts).toHaveLength(1);
    expect(t.drafts[0]).toMatchObject({ kind: 'replace', pageSlug: PAGE.slug });
  });

  it('refuses evidence that is not in the diff, and stores nothing', async () => {
    const t = tools();
    const out = await t.execute('propose_replace', {
      slug: PAGE.slug,
      old_text: 'Press Start to begin.',
      new_text: 'x',
      reason: 'r',
      evidence: ['label="Totally invented line"'],
    });
    expect(out.ok).toBe(false);
    expect(t.drafts).toHaveLength(0);
  });

  it('refuses a passage that is missing or ambiguous, and an unknown page', async () => {
    const t = tools();
    expect(
      (
        await t.execute('propose_replace', {
          slug: PAGE.slug,
          old_text: 'not on the page',
          new_text: 'x',
          reason: 'r',
          evidence,
        })
      ).ok,
    ).toBe(false);
    expect(
      (
        await t.execute('propose_replace', {
          slug: PAGE.slug,
          old_text: 'line',
          new_text: 'x',
          reason: 'r',
          evidence,
        })
      ).ok,
    ).toBe(false);
    expect(
      (
        await t.execute('propose_replace', {
          slug: 'nope',
          old_text: 'a',
          new_text: 'x',
          reason: 'r',
          evidence,
        })
      ).ok,
    ).toBe(false);
    expect(t.drafts).toHaveLength(0);
  });

  it('refuses an edit that would drop most of a page', async () => {
    const t = tools();
    const out = await t.execute('propose_replace', {
      slug: PAGE.slug,
      old_text: PAGE.body.split('\n').slice(0, 7).join('\n'),
      new_text: 'Short.',
      reason: 'r',
      evidence,
    });
    expect(out.ok).toBe(false);
  });

  it('refuses text the scrubber rejects', async () => {
    const t = tools({
      scrub: () => ({ ok: false, reason: 'contains an email address' }),
    });
    const out = await t.execute('propose_insert_after', {
      slug: PAGE.slug,
      after_text: 'Final line.',
      new_text: '\nMail a@b.co',
      reason: 'r',
      evidence,
    });
    expect(out.ok).toBe(false);
  });

  it('a second edit on the same page sees the first', async () => {
    const t = tools();
    await t.execute('propose_replace', {
      slug: PAGE.slug,
      old_text: 'Press Start to begin.',
      new_text: 'Press Begin a roleplay to begin.',
      reason: 'r',
      evidence,
    });
    const again = await t.execute('propose_replace', {
      slug: PAGE.slug,
      old_text: 'Press Start to begin.',
      new_text: 'x',
      reason: 'r',
      evidence,
    });
    expect(again.ok).toBe(false);
    const ok = await t.execute('propose_insert_after', {
      slug: PAGE.slug,
      after_text: 'Press Begin a roleplay to begin.',
      new_text: ' A timer now shows.',
      reason: 'r',
      evidence: ['+  showTimer={true}'],
    });
    expect(ok.ok).toBe(true);
  });

  it('new page: needs a free slug, a title and diff-backed evidence', async () => {
    const t = tools();
    expect(
      (
        await t.execute('propose_new_page', {
          slug: PAGE.slug,
          title: 't',
          summary: 's',
          body: 'b',
          reason: 'r',
          evidence,
        })
      ).ok,
    ).toBe(false);
    expect(
      (
        await t.execute('propose_new_page', {
          slug: 'Bad Slug',
          title: 't',
          summary: 's',
          body: 'b',
          reason: 'r',
          evidence,
        })
      ).ok,
    ).toBe(false);
    expect(
      (
        await t.execute('propose_new_page', {
          slug: 'roleplay-timer',
          title: 'Roleplay timer',
          summary: 's',
          body: 'A timer shows.',
          reason: 'r',
          evidence: ['+  showTimer={true}'],
        })
      ).ok,
    ).toBe(true);
    expect(t.drafts[0].kind).toBe('new_page');
  });

  it('never throws into the model', async () => {
    const t = new ManualSyncEditorTools(
      {
        getPage: async () => {
          throw new Error('db down');
        },
        listPages: async () => [],
        scrub: () => ({ ok: true }),
      },
      DIFF,
    );
    await expect(
      t.execute('read_manual_page', { slug: 'a' }),
    ).resolves.toMatchObject({ ok: false });
    await expect(t.execute('mystery', {})).resolves.toMatchObject({
      ok: false,
    });
  });
});

describe('ManualSyncEditorService.processEvent', () => {
  const event = {
    id: 'e1',
    sha: 'a'.repeat(40),
    affectedPages: [PAGE.slug],
    gapFiles: [],
  } as never;
  const target = { provider: 'openai', model: 'm' } as never;

  function make(
    runs: Array<{
      result: Record<string, unknown>;
      calls?: Array<[string, Record<string, unknown>]>;
    }>,
  ) {
    const queue = { complete: jest.fn(), fail: jest.fn(), requeue: jest.fn() };
    const savedDrafts: unknown[] = [];
    const apply = jest.fn().mockResolvedValue({ ok: true, revisionId: 'r1' });
    let n = 0;
    const core = {
      run: jest.fn(
        (req: {
          execute: (n: string, i: Record<string, unknown>) => Promise<unknown>;
        }) => {
          const spec = runs[n++];
          return (async function* () {
            for (const [name, input] of spec.calls ?? [])
              await req.execute(name, input);
            return { iterations: 1, costUsd: 0.01, ...spec.result };
          })();
        },
      ),
    };
    const svc = new ManualSyncEditorService(
      core as never,
      queue as never,
      {
        commitDiff: jest.fn().mockResolvedValue({
          title: 'Rename Start',
          files: [
            {
              path: 'ally-web/apps/ally-admin-dashboard/src/pages/Lab.tsx',
              patch: '+  label="Begin a roleplay"',
            },
          ],
        }),
      } as never,
      {} as never,
      { check: () => ({ ok: true }) } as never,
      {} as never,
      { findOne: async () => PAGE, find: async () => [PAGE] } as never,
      { update: jest.fn() } as never,
      {
        create: (x: unknown) => x,
        save: async (x: Array<Record<string, unknown>>) => {
          savedDrafts.push(...x);
          return x.map((d, i) => ({ ...d, id: `d${i}` }));
        },
      } as never,
      { apply } as never,
    );
    return { svc, queue, core, savedDrafts, apply };
  }

  it('skips a commit triage calls not user-visible, without running the editor', async () => {
    const { svc, queue, core } = make([
      {
        result: {
          status: 'done',
          text: '{"user_visible": false, "reason": "tests"}',
        },
      },
    ]);
    await expect(
      svc.processEvent(event, new ManualRunLedger(5), target, target),
    ).resolves.toBe('finished');
    expect(core.run).toHaveBeenCalledTimes(1);
    expect(queue.complete).toHaveBeenCalledWith('e1', true);
  });

  it('stores shadow drafts for a visible commit and completes it', async () => {
    const { svc, queue, savedDrafts } = make([
      {
        result: {
          status: 'done',
          text: '{"user_visible": true, "reason": "label"}',
        },
      },
      {
        result: { status: 'done', text: '' },
        calls: [
          [
            'propose_replace',
            {
              slug: PAGE.slug,
              old_text: 'Press Start to begin.',
              new_text: 'Press Begin a roleplay to begin.',
              reason: 'renamed',
              evidence: ['+  label="Begin a roleplay"'],
            },
          ],
        ],
      },
    ]);
    await expect(
      svc.processEvent(event, new ManualRunLedger(5), target, target),
    ).resolves.toBe('finished');
    expect(savedDrafts).toHaveLength(1);
    expect(savedDrafts[0]).toMatchObject({ status: 'shadow', kind: 'replace' });
    expect(queue.complete).toHaveBeenCalledWith('e1');
  });

  it('gives the event back untouched when the budget stops triage', async () => {
    const { svc, queue } = make([{ result: { status: 'budget', text: '' } }]);
    await expect(
      svc.processEvent(event, new ManualRunLedger(5), target, target),
    ).resolves.toBe('budget');
    expect(queue.requeue).toHaveBeenCalledWith('e1');
    expect(queue.fail).not.toHaveBeenCalled();
  });

  it('retries a commit when the provider fails', async () => {
    const { svc, queue } = make([
      { result: { status: 'provider_failed', text: '', error: 'boom' } },
    ]);
    await expect(
      svc.processEvent(event, new ManualRunLedger(5), target, target),
    ).resolves.toBe('failed');
    expect(queue.fail).toHaveBeenCalledWith('e1', 'boom');
  });

  it('shadow mode applies nothing; live mode applies each saved draft', async () => {
    const run = () => [
      {
        result: {
          status: 'done',
          text: '{"user_visible": true, "reason": "label"}',
        },
      },
      {
        result: { status: 'done', text: '' },
        calls: [
          [
            'propose_replace',
            {
              slug: PAGE.slug,
              old_text: 'Press Start to begin.',
              new_text: 'Press Begin a roleplay to begin.',
              reason: 'renamed',
              evidence: ['+  label="Begin a roleplay"'],
            },
          ] as [string, Record<string, unknown>],
        ],
      },
    ];
    const shadow = make(run());
    await shadow.svc.processEvent(
      event,
      new ManualRunLedger(5),
      target,
      target,
      'shadow',
    );
    expect(shadow.apply).not.toHaveBeenCalled();
    const live = make(run());
    await live.svc.processEvent(
      event,
      new ManualRunLedger(5),
      target,
      target,
      'live',
    );
    expect(live.apply).toHaveBeenCalledWith('d0');
  });
});
