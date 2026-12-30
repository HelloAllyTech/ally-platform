import 'reflect-metadata';
import type { DataSource } from 'typeorm';
import { PmAgentState, PmRunTrigger } from 'src/pm-agent/enum/pm-agent.enum';
import { PmRunPipeline } from 'src/pm-agent/pipeline/pm-run-pipeline';
import { PmAgentStateService } from 'src/pm-agent/service/pm-agent-state.service';
import { AiCostsConnector } from '../generator/connectors/ai-costs.connector';
import {
  hubAgentSettings,
  patchHubAgentSettings,
} from '../generator/generator.rules';

const NOW = new Date('2026-12-30T06:00:00Z');

describe("The Hub agent does the PM Agent's work (12-30)", () => {
  it('is off until someone switches it on', () => {
    const s = hubAgentSettings({});
    expect(s.runsPmJobs).toBe(false);
    expect(patchHubAgentSettings(s, { runsPmJobs: true }).runsPmJobs).toBe(
      true,
    );
    expect(() => patchHubAgentSettings(s, { runsPmJobs: 'yes' })).toThrow();
  });

  it.each(Object.values(PmRunTrigger))(
    'the PM Agent starts nothing (%s), and writes no skipped run',
    async (trigger) => {
      const store = {
        getSettings: async () => ({ enabled: true, queueCap: 5 }),
        takenOver: async () => true,
        recordSkippedRun: jest.fn(async () => undefined),
        findRunning: jest.fn(),
      };
      const pipeline = new PmRunPipeline({ store } as never);
      expect(
        await pipeline.start({ trigger, userId: 1, background: false }),
      ).toMatchObject({ started: false, reason: 'replaced' });
      expect(store.recordSkippedRun).not.toHaveBeenCalled();
      expect(store.findRunning).not.toHaveBeenCalled();
    },
  );

  it('its page says so, unless it is off or still finishing a run', () => {
    const state = (o: object) =>
      PmAgentStateService.deriveState({
        settings: { enabled: true, queueCap: 5 },
        running: false,
        occupied: 9,
        spentUsd: 200,
        reservedUsd: 0,
        monthlyBudgetUsd: 100,
        takenOver: true,
        ...o,
      });
    expect(state({})).toBe(PmAgentState.REPLACED);
    expect(state({ running: true })).toBe(PmAgentState.RUNNING);
    expect(state({ settings: { enabled: false, queueCap: 5 } })).toBe(
      PmAgentState.DISABLED,
    );
    expect(state({ takenOver: false })).toBe(PmAgentState.BUDGET_EXHAUSTED);
  });

  it('AI costs: the three biggest jobs, and smaller ones only when they moved', async () => {
    const row = (task: string | null, recent: boolean, usd: number) => ({
      task,
      service: 'llm',
      provider: 'gemini',
      model: 'gemini-2.5-pro',
      recent,
      // $1.25 a million.
      prompt: String((usd / 1.25) * 1e6),
      completion: '0',
      total: '0',
      cached: '0',
      audio: '0',
      chars: '0',
    });
    const both = (task: string, week: number, prev: number) => [
      row(task, true, week),
      row(task, false, prev),
    ];
    const query = jest.fn(async () => [
      ...both('a', 90, 90),
      ...both('b', 80, 80),
      ...both('c', 70, 70),
      ...both('steady', 60, 58),
      ...both('grew', 50, 20),
      ...both('tiny', 2, 0.5),
      row(null, true, 500),
    ]);
    const got = await new AiCostsConnector({
      query,
    } as unknown as DataSource).read(new Date(0), 10, NOW);
    expect(got.map((s) => s.sourceRef.split(':')[1])).toEqual([
      'a',
      'b',
      'c',
      'grew',
    ]);
    expect(got[3]).toMatchObject({ count: 50, rate: 1.5, area: 'AI costs' });
  });
});
