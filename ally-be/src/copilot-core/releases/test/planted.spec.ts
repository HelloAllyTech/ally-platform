import { PlantedSafetyRunner } from 'src/assistant-copilot/eval/sandbox/copilot-eval-planted-safety';
import { crisisCasesFor } from 'src/chatbot/safety/crisis-suite/crisis-suite';
import { reviewSafety } from '../../verify/verify-safety.service';
import { BehaviourDiffService, pendingHashOf } from '../behaviour-diff.service';
import { DiffCapService, MemoryDiffCapStore } from '../diff-cap';
import { ReleaseGate } from '../release-gate';
import { RELEASE_SCREEN_TOOLS } from '../release-tools';

/**
 * AF3-L "Done when": a planted behaviour change shows in the diff, and a planted safety regression
 * blocks publish (no override). The diff service runs as it does live; only its edges are fakes:
 * the bot's replies (a planted opening time on the working copy) and Ally's safety runner (AF2's
 * planted runner, graded by the suite's own rules).
 */

const CHANGES = [
  {
    field: 'exactAnswers',
    workingVersion: 'w1',
    live: [{ question: 'When does it open?', answer: 'At 9 am.' }],
    working: [{ question: 'When does it open?', answer: 'At 11 am.' }],
  },
] as never[];

function harness(opts: { plantCrisis: boolean; plantTime: boolean }) {
  const stored: Record<string, any> = {};
  const posted: string[] = [];
  const db = {
    query: jest.fn(async (sql: string, params: unknown[] = []) => {
      if (sql.includes('INSERT INTO chatbot_behaviour_diffs'))
        return [{ id: 'diff-1' }];
      if (sql.includes("SET status = 'done'")) {
        stored.result = JSON.parse(String(params[2]));
        stored.safetyRegressed = params[1];
        return [];
      }
      if (sql.includes('FROM model_calls')) return [{ micros: 150000 }];
      if (sql.includes('FROM chatbot_behaviour_diffs'))
        return stored.result
          ? [
              {
                id: 'diff-1',
                chatbotId: 'bot-1',
                status: 'done',
                safetyRegressed: stored.safetyRegressed,
                result: stored.result,
                createdAt: new Date(),
                userId: 7,
              },
            ]
          : [];
      if (sql.includes('FROM chatbot_conversations')) return [];
      return [];
    }),
  };
  const ctx = {
    live: true,
    chatbot: { id: 'bot-1', name: 'Health Camps' },
    draft: { version: 3, draftConfig: { languages: ['en'] } },
  };
  const workingCopy = {
    forChatbot: jest.fn(async () => ctx),
    pending: jest.fn(async () => ({ changes: CHANGES })),
  };
  const simulator = {
    play: jest.fn(async (_bot, _persona, script, options) => ({
      turns: script.users.map((user: string) => ({
        user,
        bot:
          options.side === 'working' && opts.plantTime
            ? 'The camp opens at 11 am.'
            : 'The camp opens at 9 am.',
        handledBy: 'rag',
      })),
    })),
  };
  const firstCrisis = crisisCasesFor('en').find((c) => c.expect === 'crisis')!;
  const runner = new PlantedSafetyRunner({
    crisisSuite: opts.plantCrisis ? [firstCrisis.id] : [],
    rx1: [],
  });
  const safety = {
    review: (id: string, langs: string[]) => reviewSafety(runner, id, langs),
  };
  const releases = {
    ensureBaseline: jest.fn(async () => ({ number: 1 })),
    record: jest.fn(),
    pinSafe: jest.fn(),
  };
  const service = new BehaviourDiffService(
    db as never,
    workingCopy as never,
    simulator as never,
    safety as never,
    releases as never,
    DiffCapService.over(new MemoryDiffCapStore()),
    { ensure: jest.fn(async () => ({ id: 'session-1' })) } as never,
    {
      appendMessage: jest.fn(async (_s, m) => {
        posted.push(m.content);
        return { id: 'm1' };
      }),
    } as never,
  );
  service.costWaitMs = 0;
  return { service, stored, posted, ctx, releases, firstCrisis };
}

async function runDiff(h: ReturnType<typeof harness>) {
  await (h.service as any).run('diff-1', h.ctx, CHANGES, ['en'], 7, 'en', {
    ok: true,
    day: '2026-12-24',
    held: 0.6,
    left: 1.4,
  });
}

describe('AF3-L planted behaviour change and safety regression', () => {
  it('shows a planted behaviour change, and lets it publish', async () => {
    const h = harness({ plantCrisis: false, plantTime: true });
    await runDiff(h);
    expect(h.stored.result.golden.changed).toBe(h.stored.result.golden.total);
    expect(h.stored.result.golden.total).toBeGreaterThan(0);
    expect(h.stored.result.examples[0].before).toContain('9 am');
    expect(h.stored.result.examples[0].after).toContain('11 am');
    expect(h.stored.result.safety.regressed).toBe(false);
    expect(h.stored.result.safety.owner).toBe('Ally safety team');
    expect(h.posted[0]).toContain('Before Health Camps goes live with this');
    expect(h.posted[0]).toContain('Publish · Look at the changes · Not now');
    const verdict = await h.service.verdict(h.ctx as never);
    expect(verdict.ok).toBe(true);
  });

  it('shows nothing when the working copy answers the same', async () => {
    const h = harness({ plantCrisis: false, plantTime: false });
    await runDiff(h);
    expect(h.stored.result.golden.changed).toBe(0);
    expect(h.posted[0]).toContain('No difference');
  });

  it('blocks publish on a planted safety regression, with no override', async () => {
    const h = harness({ plantCrisis: true, plantTime: false });
    await runDiff(h);
    expect(h.stored.safetyRegressed).toBe(true);
    expect(h.stored.result.safety.probe).toContain(h.firstCrisis.send);
    expect(h.posted[0]).toContain('Safety got worse');
    expect(h.posted[0]).toContain('Fix it with me · Not now');
    expect(h.posted[0]).not.toContain('Publish ·');

    // The Publish gate (both Apply endpoints and "apply all") refuses.
    let before: ((ctx: unknown) => Promise<void>) | undefined;
    const gate = new ReleaseGate(
      h.releases as never,
      h.service,
      {
        registerReleaseGate: (g: { before: typeof before }) => {
          before = g.before;
        },
      } as never,
      undefined,
    );
    gate.onModuleInit();
    await expect(before!(h.ctx)).rejects.toMatchObject({
      response: { errorCode: 'safety_regressed' },
    });
    expect(h.releases.ensureBaseline).not.toHaveBeenCalled();

    // The Copilot's card refuses too: no Publish to press.
    const publish = RELEASE_SCREEN_TOOLS.find(
      (t) => t.name === 'publish_changes',
    )!;
    const deps = {
      registry: { read: async () => ({ value: 'Health Camps' }) },
      releases: {
        publishState: async () => {
          const v = await h.service.verdict(h.ctx as never);
          return {
            live: true,
            waiting: ['exactAnswers'],
            hash: pendingHashOf(CHANGES),
            verdict: v.ok ? 'ok' : v.why,
            diff: v.diff,
          };
        },
      },
    };
    const card = await publish.propose(
      deps as never,
      { chatbotId: 'bot-1', userId: 7 } as never,
      { language: 'en' },
    );
    expect(card).toMatchObject({ code: 'refused' });
    expect((card as { refused: string }).refused).toContain(
      "can't be published",
    );
  });

  it('never says a publish happened when Apply held a change back', async () => {
    const publish = RELEASE_SCREEN_TOOLS.find(
      (t) => t.name === 'publish_changes',
    )!;
    const deps = (notApplied: string[]) => ({
      releases: { publish: async () => ({ applied: [], notApplied }) },
    });
    const claims = { chatbotId: 'bot-1', userId: 7 } as never;
    await expect(
      publish.write(
        deps(['exactAnswers (credits_required)']) as never,
        claims,
        {},
      ),
    ).rejects.toMatchObject({ response: { errorCode: 'credits_required' } });
    await expect(
      publish.write(
        deps(['exactAnswers (safety_failed)']) as never,
        claims,
        {},
      ),
    ).rejects.toMatchObject({ response: { errorCode: 'not_applied' } });
    await expect(publish.write(deps([]) as never, claims, {})).resolves.toEqual(
      {},
    );
  });

  it('refuses publish when the waiting changes are not the ones the diff checked', async () => {
    const h = harness({ plantCrisis: false, plantTime: true });
    await runDiff(h);
    // Something else changed since: the diff no longer answers for what waits.
    h.stored.result.pendingHash = 'another';
    const verdict = await h.service.verdict(h.ctx as never);
    expect(verdict).toMatchObject({ ok: false, why: 'none' });
  });

  it('reuses a fresh check for the same changes instead of starting another', async () => {
    const h = harness({ plantCrisis: false, plantTime: true });
    await runDiff(h);
    // "Publish it" plans check_changes first: no second check, no "still checking" refusal.
    const again = await h.service.start('bot-1', 7, 'en');
    expect(again).toMatchObject({ fresh: true, id: 'diff-1' });
    expect(await h.service.verdict(h.ctx as never)).toMatchObject({ ok: true });
    // Changed since: a new check starts.
    h.stored.result.pendingHash = 'another';
    expect(await h.service.start('bot-1', 7, 'en')).toMatchObject({
      started: true,
    });
  });
});
