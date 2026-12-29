import 'reflect-metadata';
import { BadRequestException, ConflictException } from '@nestjs/common';
import { HubIdeaPageService } from '../shelf/idea-page.service';
import type { IdeaPageRow } from '../shelf/idea-page.store';
import type {
  PageCheckAnswer,
  PageCheckAsk,
} from '../shelf/page-check-ai.client';
import { inDays, METRIC, rawPage } from './shelf.fixtures';

/**
 * 12-29: a person's own PRD passes the checks before it can be submitted. The model is faked here
 * (ally-ai tests/core/product_hub/test_page_check.py); the SQL is in idea-page.pg.spec.ts.
 */
const IDEA = '00000000-0000-4000-8000-000000000001';
const WRITER = 3;
const KEYS = [
  'believable',
  'objection_answered',
  'not_built',
  'checkable',
] as const;

const says = (over: Partial<PageCheckAnswer> = {}): PageCheckAnswer => ({
  status: 'ok',
  onePage: rawPage({ critic: null }),
  miniPrd: { userStories: ['a'], existing: [], notIncluded: [] },
  fault: null,
  checks: KEYS.map((key) => ({
    key,
    answer: 'yes',
    evidence: `${key} holds.`,
  })),
  against: null,
  criticModel: 'gpt-5.4',
  passed: true,
  costUsd: 0.03,
  ...over,
});

function world(
  o: { metrics?: (typeof METRIC)[]; budget?: number | null } = {},
) {
  const rows: IdeaPageRow[] = [];
  const asks: PageCheckAsk[] = [];
  const edits: { markdown: string }[] = [];
  const state = {
    metrics: o.metrics ?? [METRIC],
    answer: async (): Promise<PageCheckAnswer> => says(),
    doc: { title: 'Setup', version: 1 as number | null, writing: false },
    startSays: null as null | 'busy' | 'sent' | 'day_done',
    ensured: 0,
  };
  let at = Date.now() - 1000;
  const store = {
    latest: async () => rows[rows.length - 1] ?? null,
    one: async (id: string) => rows.find((r) => r.id === id) ?? null,
    start: async (r: object) => {
      if (state.startSays) return state.startSays;
      rows.push({
        id: `p${rows.length + 1}`,
        status: 'working',
        passed: false,
        fault: null,
        against: null,
        checks: [],
        createdAt: new Date((at += 10)),
        ...r,
      } as unknown as IdeaPageRow);
      return { id: rows[rows.length - 1].id };
    },
    finish: jest.fn(async (id: string, r: object) => {
      Object.assign(rows.find((x) => x.id === id)!, r);
    }),
  };
  const service = new HubIdeaPageService(
    store as never,
    {
      check: async (ask) => {
        asks.push(ask);
        return state.answer();
      },
    },
    { current: async () => state.metrics } as never,
    {
      ideaSections: async () => ({
        ...state.doc,
        sections: [
          { key: 'success', heading: 'Success', markdown: 'Fewer stop.' },
        ],
      }),
      ensure: async () => {
        state.ensured += 1;
      },
      editIdeaFromChat: async (e: { markdown: string }) => {
        edits.push(e);
        return 2;
      },
    } as never,
    {
      pageContext: async () =>
        o.budget === null
          ? null
          : {
              writer: { model: 'w' },
              critic: { model: 'c' },
              prices: {},
              definitions: '',
              wontDo: [],
              released: [],
              budgetUsd: 0.5,
            },
    } as never,
  );
  const settle = () => Promise.all([...service.running]);
  return {
    service,
    rows,
    asks,
    edits,
    state,
    settle,
    checked: async () => {
      await service.forWriter(IDEA, null);
      await settle();
    },
  };
}

describe("A person's own page (12-29)", () => {
  it('is written and checked once when its writer opens it, and may then be sent', async () => {
    const w = world();
    let answer: (a: PageCheckAnswer) => void = () => undefined;
    w.state.answer = () => new Promise((r) => (answer = r));
    expect(await w.service.forWriter(IDEA, null)).toMatchObject({
      state: 'working',
      passed: false,
    });
    await expect(w.service.toSend(IDEA, null)).rejects.toThrow(/being checked/);
    // Read again while it works, and after: nothing more is started.
    await w.service.forWriter(IDEA, null);
    answer(says());
    await w.settle();
    const view = await w.service.forWriter(IDEA, null);
    expect(view).toMatchObject({ state: 'ready', passed: true, fault: null });
    expect(view.onePage?.critic).toMatchObject({
      model: 'gpt-5.4',
      notBuilt: 'not_built holds.',
      open: [],
    });
    expect(w.asks).toHaveLength(1);
    expect(w.asks[0].prd).toContain('Fewer stop.');
    expect(await w.service.toSend(IDEA, null)).toBe('p1');
  });

  it("waits for the interview's PRD, and starts it when nothing has", async () => {
    const w = world();
    w.state.doc.writing = true;
    expect((await w.service.forWriter(IDEA, null)).state).toBe('preparing');
    w.state.doc = { title: 'Setup', version: null, writing: false };
    expect((await w.service.forWriter(IDEA, null)).state).toBe('preparing');
    expect(w.state.ensured).toBeGreaterThan(0);
    expect(w.rows).toHaveLength(0);
  });

  it('is never sent with a check that is not a yes, whatever ally-ai said of the rest', async () => {
    const w = world();
    w.state.answer = async () =>
      says({ passed: false, against: 'No payroll.' });
    await w.checked();
    expect(await w.service.forWriter(IDEA, null)).toMatchObject({
      state: 'ready',
      passed: false,
      against: 'No payroll.',
    });
    await expect(w.service.toSend(IDEA, null)).rejects.toBeInstanceOf(
      ConflictException,
    );
  });

  it("code reads ally-ai's yes again: a bet the wrong way, or on no metric of ours, does not pass", async () => {
    for (const bet of [{ to: 10 }, { metricId: 'made-up' }]) {
      const w = world();
      w.state.answer = async () => says({ onePage: rawPage({ bet }) });
      await w.checked();
      expect(w.rows[0].passed).toBe(false);
      expect(w.rows[0].fault).toBeTruthy();
    }
  });

  it('what passed is read again when it is sent: the metric may have moved past the bet', async () => {
    const w = world();
    await w.checked();
    w.state.metrics = [{ ...METRIC, value: 60 }];
    await expect(w.service.toSend(IDEA, null)).rejects.toThrow(
      /no longer holds/,
    );
  });

  it('is written again when the interview changed, and a changed page is only checked again', async () => {
    const w = world();
    await w.checked();
    w.state.doc.version = 2;
    await expect(w.service.toSend(IDEA, null)).rejects.toThrow(/changed since/);
    await w.checked();
    expect(w.asks[1].onePage).toBeUndefined();
    await w.service.change(WRITER, IDEA, null, { bet: { to: 50 } });
    await w.settle();
    w.state.doc.version = 3;
    await w.checked();
    expect(w.asks).toHaveLength(4);
    expect(w.asks[3].onePage?.bet.to).toBe(50);
    expect(w.rows[3]).toMatchObject({ editedBy: WRITER, prdVersion: 3 });
  });

  it("keeps a person's own words, and tells the critic what it asked for before", async () => {
    const w = world();
    w.state.answer = async () =>
      says({
        passed: false,
        checks: [{ key: 'believable', answer: 'fix', evidence: 'Aim lower.' }],
      });
    await w.checked();
    w.state.answer = async () =>
      says({ onePage: rawPage({ bet: { build: 'other words' } }) });
    await w.service.change(WRITER, IDEA, null, { bet: { build: 'my words' } });
    await w.settle();
    expect(w.asks[1].askedFor).toEqual(['Aim lower.']);
    expect(w.rows[1]).toMatchObject({
      passed: true,
      onePage: { bet: { build: 'my words' }, critic: { model: 'gpt-5.4' } },
    });
  });

  it('can move the bet to another metric, from its value today', async () => {
    const other = { ...METRIC, id: 'm2', name: 'Other', value: 10 };
    const w = world({ metrics: [METRIC, other] });
    await w.checked();
    await w.service.change(WRITER, IDEA, null, {
      bet: { metricId: 'm2', to: 12, by: inDays(30) },
    });
    expect(w.rows[1].onePage?.bet).toMatchObject({
      metricId: 'm2',
      from: 10,
      to: 12,
    });
    await w.settle();
    await expect(
      w.service.change(WRITER, IDEA, null, { bet: { to: 5 } }),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      w.service.change(WRITER, IDEA, null, { bet: { metricId: 'gone' } }),
    ).rejects.toThrow(/Choose the metric/);
    expect(w.asks).toHaveLength(2);
  });

  it('after a no it is written anew, reading why', async () => {
    const w = world();
    await w.checked();
    const no = { at: new Date(), feedback: 'Too broad.' };
    await expect(w.service.toSend(IDEA, no)).rejects.toThrow(/changed since/);
    await w.service.forWriter(IDEA, no);
    await w.settle();
    expect(w.asks[1].prd).toContain('Too broad.');
    expect(w.asks[1].onePage).toBeUndefined();
  });

  it('a check that broke says so, is not a no, and is not tried again by itself', async () => {
    const w = world();
    w.state.answer = async () => {
      throw new Error('down');
    };
    await w.checked();
    expect((await w.service.forWriter(IDEA, null)).state).toBe('failed');
    expect(w.asks).toHaveLength(1);
    w.state.answer = async () => says();
    await w.service.change(WRITER, IDEA, null, null);
    await w.settle();
    expect(await w.service.toSend(IDEA, null)).toBe('p2');
  });

  it('says when the budget or the day is spent, instead of letting it through', async () => {
    const poor = world({ budget: null });
    expect((await poor.service.forWriter(IDEA, null)).state).toBe('no_budget');
    await expect(poor.service.change(WRITER, IDEA, null, null)).rejects.toThrow(
      /budget/,
    );
    const w = world();
    w.state.startSays = 'day_done';
    expect((await w.service.forWriter(IDEA, null)).state).toBe('day_done');
  });

  it('puts the bet in the accepted PRD, and is off with no metric', async () => {
    const w = world();
    await w.checked();
    await w.service.keepBet(IDEA, 'p1', 1);
    expect(w.edits[0].markdown).toMatch(
      /^If we build[\s\S]*A\/B test[\s\S]*Fewer stop\.$/,
    );
    expect(await w.service.on()).toBe(true);
    expect(await world({ metrics: [] }).service.on()).toBe(false);
  });
});
