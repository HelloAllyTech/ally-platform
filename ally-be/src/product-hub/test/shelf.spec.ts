import { hubDateWords } from '../hub-day';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import {
  cleanMeasurement,
  cleanMetric,
  goalState,
} from '../shelf/metrics.rules';
import { HubMetricsService } from '../shelf/metrics.service';
import {
  applyEdit,
  betSentence,
  keepParts,
  type OnePage,
  parseOnePage,
  withOnePage,
} from '../shelf/one-page.rules';
import { SHELF } from '../shelf/shelf.constants';
import { HubShelfService } from '../shelf/shelf.service';
import { inDays, METRIC, rawPage } from './shelf.fixtures';

const page = (over = {}) => parseOnePage(rawPage(over), [METRIC]) as OnePage;

describe('The one page a run sends (12-29)', () => {
  it("keeps a page that holds, with today's value from the metric and not from the model", () => {
    const p = page({ bet: { from: 3 } });
    expect(p.bet.from).toBe(40);
    expect(p.metric).toMatchObject({ name: METRIC.name, value: 40 });
  });

  it('keeps what the critic still wanted better, for the product owner to weigh', () => {
    expect(page().critic!.open).toEqual([]);
    const critic = { ...page().critic, open: [' The check is  thin. ', 7, ''] };
    expect(page({ critic }).critic!.open).toEqual(['The check is thin.']);
  });

  it.each([
    ['no page', undefined, /no metric/],
    [
      'a metric that was not sent',
      rawPage({ bet: { metricId: 'other' } }),
      /no metric/,
    ],
    ['no critic', rawPage({ critic: null }), /critic/],
    [
      'a critic that skipped a check',
      rawPage({ critic: { model: 'm', believable: 'x' } }),
      /critic/,
    ],
    ['the wrong way', rawPage({ bet: { to: 30 } }), /should go up from 40/],
    ['no change', rawPage({ bet: { to: 40 } }), /should go up/],
    ['no target', rawPage({ bet: { to: 'lots' } }), /where the metric/],
    ['a past date', rawPage({ bet: { by: '2020-01-01' } }), /next year/],
    ['a date years ahead', rawPage({ bet: { by: inDays(800) } }), /next year/],
    ['no objection', rawPage({ objection: { text: ' ' } }), /objection/],
    ['an unknown effort', rawPage({ effort: { size: 'huge' } }), /effort/],
    ['nothing to see', rawPage({ sees: [] }), /would see/],
    ['an unknown check', rawPage({ check: { kind: 'vibes' } }), /checked/],
  ])('refuses %s', (_n, raw, why) => {
    expect(parseOnePage(raw, [METRIC])).toEqual(expect.stringMatching(why));
  });

  it('a metric nobody has measured needs a way to get its value, not a target', () => {
    const unmeasured = { ...METRIC, value: null, measuredOn: null };
    expect(parseOnePage(rawPage(), [unmeasured])).toMatch(/no value yet/);
    const p = parseOnePage(
      rawPage({ bet: { collect: 'Count finished setups each week' } }),
      [unmeasured],
    ) as OnePage;
    expect(p.bet).toMatchObject({ from: null, to: null });
    expect(betSentence(p)).toMatch(
      /should go up by .* It has no value yet: Count finished setups each week\.$/,
    );
  });

  it('says the bet in one sentence, and puts it first under how we know it worked', () => {
    const p = page();
    expect(betSentence(p)).toBe(
      `If we build a shorter setup for new operators, “${METRIC.name}” should go from 40% to 55% by ${hubDateWords(p.bet.by)}, because most people stop at step three.`,
    );
    const s = withOnePage({ success: 'old', problem: 'p' }, p);
    expect(s.problem).toBe('p');
    expect(s.success).toMatch(/^If we build[^]*A\/B test: Half[^]*old$/);
    expect(withOnePage({ success: 'old' }, null)).toEqual({ success: 'old' });
  });
});

describe('Changing it by hand (12-29)', () => {
  const mini = {
    userStories: ['a', 'b', 'c'],
    existing: [],
    notIncluded: ['z'],
  };
  const draft = () => ({
    title: 'Short setup',
    onePage: page(),
    miniPrd: mini,
  });

  it('replaces only what was sent, and says what changed', () => {
    const out = applyEdit(draft(), {
      title: ' Shorter  setup ',
      bet: { to: 50, metricId: 'x', from: 1 } as never,
      userStories: ['a', ''],
    });
    expect(out).toMatchObject({
      title: 'Shorter setup',
      onePage: { bet: { to: 50, from: 40, metricId: METRIC.id } },
      miniPrd: { userStories: ['a'], notIncluded: ['z'] },
      changed: ['title', 'the bet', 'what is in it'],
    });
  });

  it('refuses a change that breaks the bet', () => {
    expect(applyEdit(draft(), { bet: { to: 10 } })).toMatch(/should go up/);
    expect(applyEdit(draft(), { objection: { answer: '' } })).toMatch(
      /missing/,
    );
    expect(applyEdit(draft(), { title: '' })).toMatch(/title/);
  });

  it('approving part moves the rest to what is left out', () => {
    expect(keepParts(mini, [0, 2])).toEqual({
      userStories: ['a', 'c'],
      existing: [],
      notIncluded: ['z', 'b'],
    });
    expect(keepParts(mini, [2, 1, 0])).toBeNull();
    expect(keepParts(mini, [])).toMatch(/at least one/);
    expect(keepParts(mini, [3])).toMatch(/changed since/);
  });
});

describe('Metrics (12-29)', () => {
  it('tidies a metric and refuses what makes no sense', () => {
    expect(cleanMetric({ name: '  A  b ' }, true)).toEqual({ name: 'A b' });
    expect(() => cleanMetric({}, true)).toThrow(/name/);
    expect(() => cleanMetric({ direction: 'left' as never }, false)).toThrow();
    expect(cleanMeasurement(3, undefined, '2026-12-29')).toEqual({
      value: 3,
      measuredOn: '2026-12-29',
    });
    expect(() => cleanMeasurement(3, '2026-12-30', '2026-12-29')).toThrow(
      /happened/,
    );
    expect(() => cleanMeasurement(3, '2026-02-31', '2026-12-29')).toThrow();
    expect(() => cleanMeasurement(NaN, null, '2026-12-29')).toThrow(/number/);
  });

  const service = (editor: boolean) => {
    const store = {
      current: jest.fn(async () => [METRIC]),
      values: jest.fn(async () => new Map()),
      readStates: jest.fn(async () => new Map()),
      goals: jest.fn(
        async () =>
          new Map([
            [
              METRIC.id,
              { was: 'Old', statement: 'New', section: 'Aims', inForce: true },
            ],
          ]),
      ),
      insert: jest.fn(async () => 'new'),
      update: jest.fn(async () => true),
      archive: jest.fn(async () => true),
      addValue: jest.fn(async () => true),
    };
    const read = jest.fn(async () => undefined);
    return {
      store,
      read,
      metrics: new HubMetricsService(
        store,
        { ownerIds: async () => (editor ? [1] : [9]) },
        { read } as never,
        {
          statements: async () => ({
            version: 1,
            statements: [
              { id: 's', section: 'Aims', statement: 'New' } as never,
            ],
          }),
        },
      ),
    };
  };

  it('says when the strategy behind a metric changed, only to who keeps it (12-30)', async () => {
    const goal = { was: 'A  b', statement: 'A b', section: 'S', inForce: true };
    expect(goalState(goal)).toMatchObject({ changed: null, was: null });
    expect(goalState({ ...goal, statement: 'C' })).toMatchObject({
      changed: 'changed',
      was: 'A  b',
    });
    expect(goalState({ ...goal, inForce: false }).changed).toBe('removed');
    const keeper = await service(true).metrics.list(1);
    expect(keeper.goals).toEqual([
      { id: 's', section: 'Aims', statement: 'New' },
    ]);
    expect(keeper.metrics[0].goal?.changed).toBe('changed');
    const reader = await service(false).metrics.list(1);
    expect(reader.goals).toEqual([]);
    expect(reader.metrics[0].goal).toBeNull();
  });

  it('a metric set to read itself is read at once, and only when that is what changed (12-30)', async () => {
    const { metrics, store, read } = service(true);
    await metrics.change(1, METRIC.id, { name: 'x' });
    expect(read).not.toHaveBeenCalled();
    const reading = { key: 'practice_cost' as const };
    await metrics.change(1, METRIC.id, { reading });
    expect(store.update).toHaveBeenLastCalledWith(METRIC.id, { reading });
    expect(read).toHaveBeenCalledWith(METRIC.id, reading);
    await metrics.change(1, METRIC.id, { reading: null });
    expect(store.update).toHaveBeenLastCalledWith(METRIC.id, { reading: null });
    expect(read).toHaveBeenCalledTimes(1);
    await expect(
      metrics.change(1, METRIC.id, { reading: { key: 'mood' } as never }),
    ).rejects.toThrow(/numbers Ally can read/);
  });

  it('everyone reads them; only a product owner changes them', async () => {
    const { metrics, store } = service(false);
    expect(await metrics.list(2)).toMatchObject({
      canEdit: false,
      metrics: [{ id: METRIC.id, values: [] }],
    });
    for (const call of [
      metrics.add(2, { name: 'x' }),
      metrics.change(2, METRIC.id, { name: 'x' }),
      metrics.measure(2, METRIC.id, { value: 1 }),
      metrics.remove(2, METRIC.id),
    ])
      await expect(call).rejects.toBeInstanceOf(ForbiddenException);
    for (const k of ['insert', 'update', 'archive', 'addValue'] as const)
      expect(store[k]).not.toHaveBeenCalled();
  });

  it('adds one with its first value, and refuses a second with the same name', async () => {
    const { metrics, store } = service(true);
    await metrics.add(1, { name: 'Other', value: 2, measuredOn: '2026-12-01' });
    expect(store.addValue).toHaveBeenCalledWith(
      'new',
      { value: 2, measuredOn: '2026-12-01' },
      1,
    );
    await expect(
      metrics.add(1, { name: METRIC.name.toUpperCase() }),
    ).rejects.toBeInstanceOf(ConflictException);
  });
});

describe('The shelf (12-29)', () => {
  const OWNER = 1;
  const draftOf = (id: string, over = {}) => ({
    id,
    title: `PRD ${id}`,
    summary: 's',
    state: 'with_owner',
    onePage: page(),
    miniPrd: { userStories: ['a'], existing: [], notIncluded: [] },
    prd: {},
    claims: [],
    ...over,
  });
  const world = (o: Record<string, any> = {}) => {
    const drafts: Record<string, any> = Object.fromEntries(
      (o.drafts ?? []).map((d: any) => [d.id, d]),
    );
    const talk: any[] = [];
    const store = {
      writesSince: jest.fn(async () => o.writes ?? 0),
      places: jest.fn(async () => o.places ?? 10),
      askForPlaces: jest.fn(async (_day: string, n: number) => {
        o.places = n;
      }),
      backlog: jest.fn(async () => o.backlog ?? 9),
      fellOut: jest.fn(async () => []),
      saveEdit: jest.fn(o.save ?? (async () => true)),
      talk: jest.fn(async () => talk),
      ask: jest.fn(async (_d: string, userId: number, body: string) => {
        if (o.askSays) return o.askSays;
        talk.push({ id: 't1', userId, kind: 'question', body, reply: null });
        return { id: 't1' };
      }),
      answer: jest.fn(async (_id: string, reply: string | null) => {
        talk[0].reply = reply;
      }),
    };
    const answerer = {
      answer: jest.fn<Promise<string | null>, any[]>(
        o.answer ?? (async () => 'Because five people said so.'),
      ),
    };
    const placeFree = jest.fn();
    const service = new HubShelfService(
      store as never,
      {
        draft: async (id: string) => drafts[id] ?? null,
        settingsRaw: async () => ({ enabled: true, monthlyUsd: 100 }),
        runningRun: async () => o.running ?? null,
        spentSince: async () => o.spent ?? 0,
        signals: async () => [{ source: 'note', quote: 'setup is slow' }],
      } as never,
      {
        ownerIds: async () => [OWNER],
        waiting: async () => o.rows ?? [],
      } as never,
      { current: async () => (o.off ? [] : [METRIC]) } as never,
      { hasToggle: async () => true } as never,
      answerer,
      undefined,
      undefined,
      undefined,
      undefined,
      { placeFree },
    );
    return { service, store, answerer, placeFree };
  };
  const agentRow = (id: string) => ({
    id: `d-${id}`,
    origin: 'agent',
    generatedDraftId: id,
    title: id,
    submittedAt: new Date('2026-12-20'),
  });
  const personRow = {
    id: 'd-p',
    origin: 'manual',
    ideaId: 'i1',
    ideaState: 'in_interview',
    title: 'A person’s',
    submittedAt: new Date('2026-12-28'),
    ownerName: 'Someone',
  };

  it('is off, and shows nothing new, while there is no metric', async () => {
    const { service, store } = world({ off: true, rows: [agentRow('a')] });
    expect(await service.shelf(OWNER)).toMatchObject({ on: false, items: [] });
    expect(store.backlog).not.toHaveBeenCalled();
  });

  it("shows all that wait, people's own first, and never one without a page", async () => {
    const ids = Array.from({ length: 12 }, (_, n) => `a${n}`);
    const { service } = world({
      rows: ['old', ...ids].map(agentRow).concat(personRow as never),
      drafts: [
        draftOf('old', { onePage: null }),
        ...ids.map((x) => draftOf(x)),
      ],
    });
    const s = await service.shelf(2);
    expect(s.items.map((i) => i.title)).toEqual([
      'A person’s',
      ...ids.map((x) => `PRD ${x}`),
    ]);
    expect(s).toMatchObject({ canDecide: false, places: 10, next: 'full' });
  });

  it('shows what the critic doubts, after the ones it believes, with the doubt', async () => {
    const critic = {
      ...page().critic,
      open: ['The jump is a guess.'],
      doubted: true,
    };
    const { service } = world({
      rows: ['weak', 'good'].map(agentRow),
      drafts: [draftOf('weak', { onePage: page({ critic }) }), draftOf('good')],
    });
    expect((await service.shelf(OWNER)).items).toMatchObject([
      { title: 'PRD good', doubt: null },
      { title: 'PRD weak', doubt: 'The jump is a guess.' },
    ]);
  });

  it('a PRD with an unanswered question needs work, and comes after the ready ones', async () => {
    const questions = [{ status: 'asked' }, { status: 'answered' }];
    const { service } = world({
      rows: ['asks', 'good'].map(agentRow),
      drafts: [draftOf('asks', { questions } as never), draftOf('good')],
    });
    expect((await service.shelf(OWNER)).items).toMatchObject([
      { title: 'PRD good', ready: true, openQuestions: 0 },
      { title: 'PRD asks', ready: false, openQuestions: 1 },
    ]);
  });

  it('writes five more when asked, at once, and only for the product owner', async () => {
    const ids = Array.from({ length: 12 }, (_, n) => `a${n}`);
    const w = world({
      rows: ids.map(agentRow),
      drafts: ids.map((x) => draftOf(x)),
    });
    expect(
      await w.service.more(OWNER, new Date('2026-12-30T20:00:00Z')),
    ).toMatchObject({ places: 17, next: 'soon' });
    // The day is India's.
    expect(w.store.askForPlaces).toHaveBeenCalledWith('2026-12-31', 17);
    expect(w.placeFree).toHaveBeenCalledWith(true);
    await expect(w.service.more(2)).rejects.toBeInstanceOf(ForbiddenException);
    for (const o of [{ spent: 100 }, { writes: SHELF.WRITES_PER_DAY }]) {
      const none = world(o);
      await expect(none.service.more(OWNER)).rejects.toBeInstanceOf(
        ConflictException,
      );
      expect(none.placeFree).not.toHaveBeenCalled();
    }
  });

  it.each([
    [{ running: { trigger: 'candidate' } }, 'writing'],
    [{ running: { trigger: 'schedule' } }, 'looking'],
    [{ spent: 100 }, 'budget_spent'],
    [{ writes: SHELF.WRITES_PER_DAY }, 'day_done'],
    [{ backlog: 0 }, 'looking'],
    [{}, 'soon'],
  ])('says what fills the next place: %j', async (o, next) => {
    expect((await world(o).service.shelf(OWNER)).next).toBe(next);
  });

  it('a product owner edits while it waits; nobody else, and not once decided', async () => {
    const { service, store } = world({
      drafts: [draftOf('a'), draftOf('done', { state: 'accepted' })],
    });
    expect(await service.edit(OWNER, 'a', { bet: { to: 60 } })).toEqual({
      changed: ['the bet'],
    });
    expect(store.saveEdit.mock.calls[0]).toMatchObject([
      'a',
      { onePage: { bet: { to: 60 } } },
      { userId: OWNER, before: { onePage: { bet: { to: 55 } } } },
    ]);
    expect(await service.edit(OWNER, 'a', {})).toEqual({ changed: [] });
    expect(store.saveEdit).toHaveBeenCalledTimes(1);
    await expect(service.edit(2, 'a', {})).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    await expect(service.edit(OWNER, 'done', {})).rejects.toBeInstanceOf(
      ConflictException,
    );
    await expect(
      service.edit(OWNER, 'a', { bet: { to: 1 } }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it("keeps someone else's change made in between, and gives up after a few", async () => {
    const d = draftOf('a');
    let first = true;
    const { service, store } = world({
      drafts: [d],
      save: async () => {
        if (!first) return true;
        first = false;
        d.title = 'Theirs';
        return false;
      },
    });
    await service.edit(OWNER, 'a', { bet: { to: 60 } });
    expect(store.saveEdit.mock.calls[1]).toMatchObject([
      'a',
      { title: 'Theirs', onePage: { bet: { to: 60 } } },
      { before: { title: 'Theirs' } },
    ]);
    const busy = world({ drafts: [draftOf('a')], save: async () => false });
    await expect(
      busy.service.edit(OWNER, 'a', { bet: { to: 60 } }),
    ).rejects.toThrow(/Someone else/);
  });

  it.each([
    ['busy', /still being answered/],
    ['day_done', /tomorrow/],
  ])('asks no model when the store says %s', async (askSays, words) => {
    const { service, answerer } = world({ drafts: [draftOf('a')], askSays });
    await expect(service.ask(OWNER, 'a', 'Why?')).rejects.toThrow(words);
    expect(answerer.answer).not.toHaveBeenCalled();
  });

  it('answers a question from the PRD and its sources, and marks a failed one', async () => {
    const w = world({ drafts: [draftOf('a')] });
    expect(await w.service.ask(OWNER, 'a', ' Why now? ')).toEqual({ id: 't1' });
    await Promise.all(w.service.running);
    const sent = (w.answerer.answer.mock.calls as any)[0][0];
    expect(sent.question).toBe('Why now?');
    expect(sent.proposal).toMatch(/If we build[^]*\(note\) setup is slow/);
    expect(w.store.answer).toHaveBeenCalledWith(
      't1',
      'Because five people said so.',
    );
    const broken = world({
      drafts: [draftOf('a')],
      answer: async () => {
        throw new Error('down');
      },
    });
    await broken.service.ask(OWNER, 'a', 'Why?');
    await Promise.all(broken.service.running);
    expect(broken.store.answer).toHaveBeenCalledWith('t1', null);
    await expect(w.service.ask(2, 'a', 'Why?')).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });
});
