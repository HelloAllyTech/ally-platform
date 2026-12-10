import { AgentGatewayRefusal } from 'src/agent-gateway/agent-gateway.types';
import { InterviewGatewayTools } from '../interview/interview-gateway-tools.service';
import {
  endStep,
  hasStepLine,
  startStep,
  trailOf,
  type ResearchStep,
} from '../interview/research-steps';

/**
 * Board I, research you can watch: each research step is a plain line written by code from the
 * tool's name and its answer's shape (counts, item codes, page titles), never a model's words or
 * a person's; a failed source is one "Couldn't reach … — carried on without it" line.
 */
describe('Product Hub research steps (board I)', () => {
  const at = new Date('2026-12-11T10:00:00Z');
  const done = (tool: string, answer: Record<string, unknown> | null) =>
    endStep(tool, answer, at);

  describe('lines from the answer shape', () => {
    it('the Roadmap: a count and the item codes, never the titles', () => {
      const out = done('roadmap_search', {
        ok: true,
        class: 'roadmap',
        items: [
          {
            title: 'Supervisor report for Priya Sharma',
            text: 'Asked by priya@example.org',
            sourceRef: 'roadmap:OPP-0038',
          },
        ],
      });
      expect(out).toMatchObject({
        status: 'done',
        label: 'Searched the Roadmap',
        detail: '1 similar idea (OPP-0038)',
      });
      expect(JSON.stringify(out)).not.toMatch(/Priya|example\.org/);
    });

    it('the Strategy page: counts of bets and goals', () => {
      expect(
        done('hub_strategy_overview', {
          ok: true,
          summary: 'x',
          bets: [{}, {}],
          strategyGoals: ['a'],
          productGoals: [],
        }),
      ).toMatchObject({
        label: 'Read the Strategy page',
        detail: '2 bets, 1 goal',
      });
    });

    it('user interviews: a count of notes, no names or words', () => {
      const out = done('user_interviews', {
        ok: true,
        items: [
          { title: 'Call with Asha', text: 'She said…', sourceRef: 'x' },
          { title: 'Call with Ravi', text: 'He said…', sourceRef: 'y' },
        ],
      });
      expect(out).toMatchObject({
        label: 'Read user interviews',
        detail: '2 notes',
      });
      expect(JSON.stringify(out)).not.toMatch(/Asha|Ravi|said/);
    });

    it('usage: the window it covers', () => {
      expect(
        done('analytics_usage', {
          ok: true,
          window: { label: 'last 90 days' },
          items: [{ title: 'Active learners', sourceRef: 'analytics:usage' }],
        }),
      ).toMatchObject({ label: 'Checked usage', detail: 'last 90 days' });
    });

    it('the Manual: a count and the first page title', () => {
      expect(
        done('manual_search', {
          ok: true,
          items: [
            { title: 'Track progress', sourceRef: 'manual:track-progress' },
            { title: 'Tracks', sourceRef: 'manual:tracks' },
          ],
        }),
      ).toMatchObject({ detail: '2 pages (Track progress)' });
    });

    it('nothing found says so', () => {
      expect(done('search_code', { ok: true, results: [] })).toMatchObject({
        label: 'Searched the code',
        detail: 'nothing found',
      });
    });

    it('the context read: checks settled so far', () => {
      expect(
        done('hub_interview_context', {
          ok: true,
          criteria: [{ verdict: 'met' }, { verdict: 'not_met' }],
        }),
      ).toMatchObject({ detail: '1 of 2 checks settled' });
    });

    it('a failed or refused source carries on without it', () => {
      for (const answer of [
        { ok: false, error: 'search_failed' },
        { refused: 'source_unavailable' },
        null,
      ]) {
        expect(done('analytics_usage', answer)).toEqual({
          status: 'failed',
          label: "Couldn't reach usage analytics",
          detail: 'carried on without it',
          endedAt: at.toISOString(),
        });
      }
    });

    it('drafting tools have no line; noting findings is not a source', () => {
      expect(hasStepLine('hub_ask_question')).toBe(false);
      expect(hasStepLine('hub_submit_grades')).toBe(false);
      expect(startStep('s', 'hub_record_research', at).source).toBe(false);
      expect(startStep('s', 'roadmap_search', at)).toMatchObject({
        status: 'running',
        label: 'Searching the Roadmap',
        source: true,
      });
    });
  });

  describe('the trail the page reads', () => {
    const step = (p: Partial<ResearchStep>): ResearchStep => ({
      id: Math.random().toString(36),
      tool: 't',
      source: true,
      status: 'done',
      label: 'Read x',
      detail: '1',
      at: at.toISOString(),
      ...p,
    });

    it('keeps order, shows a repeated line once, and the running step while running', () => {
      const steps = [
        step({ label: 'A' }),
        step({ label: 'A' }),
        step({ label: 'B', status: 'failed' }),
        step({ label: 'C', status: 'running', detail: null }),
      ];
      expect(trailOf(steps, true).map((l) => `${l.status}:${l.label}`)).toEqual(
        ['done:A', 'failed:B', 'running:C'],
      );
      // Finished: a call that never came back is left out.
      expect(trailOf(steps, false).map((l) => l.label)).toEqual(['A', 'B']);
    });

    it('older runs with no steps read as none', () => {
      expect(trailOf(null, false)).toEqual([]);
      expect(trailOf(undefined, true)).toEqual([]);
    });
  });

  describe('the gateway writes each step as it starts and ends', () => {
    const make = (searchCode: () => Promise<Record<string, unknown>>) => {
      const steps: ResearchStep[] = [];
      const store = {
        appendToolCall: async () => undefined,
        startStep: async (_run: string, s: ResearchStep) => {
          steps.push({ ...s });
        },
        endStep: async (
          _run: string,
          id: string,
          patch: Partial<ResearchStep>,
        ) => {
          Object.assign(steps.find((s) => s.id === id)!, patch);
        },
      };
      const tools = new InterviewGatewayTools(
        { register: () => undefined } as never,
        store as never,
        {} as never,
        { searchCode } as never,
        {} as never,
        {} as never,
      );
      const tool = tools.tools().find((t) => t.name === 'search_code')!;
      return { steps, run: () => tool.run({ query: 'tracks' }, ctx) };
    };
    const ctx = { agent: 'hub', runId: 'run-1', tool: 'search_code' };

    it('running while the call is out, done with its count after, answer unchanged', async () => {
      let release!: () => void;
      const answer = { ok: true, results: [{ repo: 'r', path: 'a.ts' }] };
      const w = make(
        () =>
          new Promise((resolve) => {
            release = () => resolve(answer);
          }),
      );
      const pending = w.run();
      await new Promise((r) => setImmediate(r));
      expect(w.steps).toHaveLength(1);
      expect(w.steps[0]).toMatchObject({
        status: 'running',
        label: 'Searching the code',
      });
      release();
      await expect(pending).resolves.toBe(answer);
      expect(w.steps[0]).toMatchObject({
        status: 'done',
        label: 'Searched the code',
        detail: '1 file',
      });
    });

    it('a throw is a failed line and still reaches the gateway', async () => {
      const w = make(async () => {
        throw new AgentGatewayRefusal('source_unavailable');
      });
      await expect(w.run()).rejects.toBeInstanceOf(AgentGatewayRefusal);
      expect(w.steps[0]).toMatchObject({
        status: 'failed',
        label: "Couldn't reach the code",
        detail: 'carried on without it',
      });
    });

    it('a step that cannot be written never fails the call', async () => {
      const answer = { ok: true, results: [] };
      const store = {
        appendToolCall: async () => undefined,
        startStep: async () => {
          throw new Error('db down');
        },
        endStep: async () => {
          throw new Error('db down');
        },
      };
      const tools = new InterviewGatewayTools(
        { register: () => undefined } as never,
        store as never,
        {} as never,
        { searchCode: async () => answer } as never,
        {} as never,
        {} as never,
      );
      const tool = tools.tools().find((t) => t.name === 'search_code')!;
      await expect(tool.run({ query: 'x' }, ctx)).resolves.toBe(answer);
    });
  });
});
