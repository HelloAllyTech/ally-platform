import { ConflictException, ForbiddenException } from '@nestjs/common';
import { DecisionCardRetry } from '../decision-cards/decision-cards.service';
import { cardProblem } from '../decision-cards/decision-cards.rules';
import {
  askNow,
  builtByBuilder,
  byCode,
  type MergedPull,
  releaseCard,
  type ReleaseAskFacts,
} from '../outcomes/release-ask.rules';
import { HubReleaseAskService } from '../outcomes/release-ask.service';

const NOW = new Date('2026-12-30T06:00:00Z');
const ago = (days: number) => new Date(+NOW - days * 86_400_000);
const pull = (
  days: number,
  title = 'feat: bed signs (OPP-0142)',
  n = 7,
): MergedPull => ({
  number: n,
  title,
  url: `https://github.com/x/pull/${n}`,
  mergedAt: ago(days),
});
const facts = (over: Partial<ReleaseAskFacts> = {}): ReleaseAskFacts => ({
  id: 'o1',
  code: 'OPP-0142',
  title: 'A sign for every bed',
  leaderUserId: 5,
  stageSetAt: null,
  builderSessionId: null,
  asked: 0,
  lastStatus: null,
  lastAnswer: null,
  lastAnsweredAt: null,
  ...over,
});
const answered = (lastAnswer: string, days: number) =>
  facts({
    asked: 1,
    lastStatus: 'answered',
    lastAnswer,
    lastAnsweredAt: ago(days),
  });

describe('"Is it live?" (12-30)', () => {
  it('finds a PRD by its whole code in the title', () => {
    const by = byCode([
      pull(1),
      pull(1, 'fix(opp-0142): opp-0142 again', 8),
      pull(1, 'feat: OPP-01421', 9),
      pull(1, 'chore: opportunities', 10),
    ]);
    expect(by.get('OPP-0142')!.map((p) => p.number)).toEqual([7, 8]);
    expect([...by.keys()]).toEqual(['OPP-0142', 'OPP-01421']);
  });

  it.each([
    ['nothing merged', facts(), [], false],
    ['it merged a day ago', facts(), [pull(1)], false],
    ['more merged a day ago', facts(), [pull(9), pull(1)], false],
    ['it merged four days ago', facts(), [pull(4)], true],
    ['it moved since', facts({ stageSetAt: ago(2) }), [pull(4)], false],
    ['it moved before', facts({ stageSetAt: ago(6) }), [pull(4)], true],
    ['it is asked now', facts({ lastStatus: 'open' }), [pull(4)], false],
    ['not live, five days ago', answered('not_live', 5), [pull(9)], false],
    ['not live, a week ago', answered('not_live', 7), [], true],
    ['more to build, a month ago', answered('more', 30), [pull(31)], false],
    ['more to build, and it merged', answered('more', 9), [pull(4)], true],
    [
      'reopened after a yes',
      { ...answered('live', 20), stageSetAt: ago(8) },
      [pull(21)],
      false,
    ],
  ])('%s', (_n, f, pulls, ask) => {
    expect(askNow(f, pulls, NOW)).toBe(ask);
  });

  it('posts a card that holds, to its builder, with its newest pull requests', () => {
    const card = releaseCard(facts({ asked: 1 }), [
      pull(9),
      pull(4, 'feat: signs', 8),
    ]);
    expect(cardProblem(card)).toBeNull();
    expect(card).toMatchObject({
      externalRef: 'o1:2',
      recipientUserId: 5,
      title: 'Is it live? A sign for every bed',
    });
    expect(card.sources.map((s) => s.url)).toEqual([
      expect.stringContaining('OPP-0142'),
      'https://github.com/x/pull/8',
      'https://github.com/x/pull/7',
    ]);
    // Long titles and none at all still make a card.
    expect(
      cardProblem(
        releaseCard(facts({ title: 'x'.repeat(300) }), [
          pull(4, 'y'.repeat(200)),
        ]),
      ),
    ).toBeNull();
    expect(cardProblem(releaseCard(facts(), []))).toBeNull();
  });

  const world = (o: Record<string, any> = {}) => {
    const cards = {
      registerResume: jest.fn(),
      post: jest.fn(async () => ({ posted: true })),
      withdraw: jest.fn(async () => true),
    };
    const store = {
      building: jest.fn(async () => o.building ?? [facts()]),
      stale: async () => o.stale ?? [],
      code: async () => 'OPP-0142',
    };
    const markReleased = jest.fn(o.release ?? (async () => ({})));
    const pulls = jest.fn(
      o.pulls ?? (async () => [{ ...pull(4), mergedAt: ago(4).toISOString() }]),
    );
    const service = new HubReleaseAskService(
      store as never,
      cards as never,
      { markReleased } as never,
      { states: async () => new Map(o.builds ?? []) } as never,
      { mergedPullsTitled: pulls } as never,
    );
    service.onModuleInit();
    const answer = (optionKey: string) =>
      cards.registerResume.mock.calls[0][1]({
        externalRef: 'o1:1',
        recipientUserId: 5,
        answeredBy: 5,
        answer: { optionKey },
      });
    return { service, cards, store, markReleased, pulls, answer };
  };

  it('asks once an hour at most, and takes back what no longer matters', async () => {
    const w = world({ stale: ['o9:1'] });
    await w.service.advance(NOW);
    await w.service.advance(new Date(+NOW + 15 * 60_000));
    expect(w.pulls).toHaveBeenCalledTimes(1);
    expect(w.cards.withdraw).toHaveBeenCalledWith('hub_release', 'o9:1');
    expect(w.cards.post).toHaveBeenCalledTimes(1);
    await w.service.advance(new Date(+NOW + 61 * 60_000));
    expect(w.pulls).toHaveBeenCalledTimes(2);
  });

  it("asks about Builder's work once none of it is open, and with GitHub down", async () => {
    const pr = (over: object) => ({
      repo: 'ally-be',
      number: 3,
      url: 'https://github.com/x/pull/3',
      state: 'closed',
      merged: true,
      mergedAt: ago(5),
      ...over,
    });
    expect(builtByBuilder([])).toEqual([]);
    const run = async (prs: object[]) => {
      const w = world({
        building: [facts({ builderSessionId: 's1' })],
        builds: [['s1', { prs }]],
        pulls: async () => {
          throw new Error('down');
        },
      });
      await w.service.advance(NOW);
      return w.cards.post.mock.calls.length;
    };
    expect(await run([pr({})])).toBe(1);
    expect(
      await run([
        pr({}),
        pr({ number: 4, state: 'open', merged: false, mergedAt: null }),
      ]),
    ).toBe(0);
    expect(await run([pr({ merged: false, mergedAt: null })])).toBe(0);
  });

  it('marks it released on a yes only, as the person who said so', async () => {
    const w = world();
    await w.answer('not_live');
    await w.answer('more');
    expect(w.markReleased).not.toHaveBeenCalled();
    await w.answer('live');
    expect(w.markReleased).toHaveBeenCalledWith(5, 'OPP-0142');
  });

  it('lets it be when it was released meanwhile, and asks again when it was refused', async () => {
    const gone = world({
      release: async () => {
        throw new ConflictException('It is already released.');
      },
    });
    await expect(gone.answer('live')).resolves.toBeUndefined();
    const refused = world({
      release: async () => {
        throw new ForbiddenException('Only its leader can mark it released.');
      },
    });
    await expect(refused.answer('live')).rejects.toThrow(DecisionCardRetry);
  });
});
