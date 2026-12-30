import {
  hubAgentSettings,
  monthLimitUsd,
  monthSpentUsd,
  patchHubAgentSettings,
  runBudget,
  runCapUsd,
} from '../generator/generator.rules';
import { PmAgentBudgetService } from 'src/pm-agent/service/pm-agent-budget.service';
import { PmAgentStateService } from 'src/pm-agent/service/pm-agent-state.service';
import { PmAgentState } from 'src/pm-agent/enum/pm-agent.enum';
import { StrategyBudgetLevel } from 'src/strategy-agent/enum/strategy-agent.enum';
import { withShared } from 'src/strategy-agent/util/strategy-budget.util';

const NOW = new Date('2026-12-30T06:00:00Z');
const own = hubAgentSettings({ monthlyUsd: 30 });
const shared = hubAgentSettings({ monthlyUsd: 30, sharedMonthlyUsd: 200 });

describe('One budget for every agent, in each of them (12-30)', () => {
  it('changes nothing until a total is set', async () => {
    const store = { spentSince: jest.fn(async () => 12) };
    const agents = { spend: jest.fn(), shownSpend: jest.fn() };
    expect(own.sharedMonthlyUsd).toBe(0);
    expect([monthLimitUsd(own), runCapUsd(own)]).toEqual([30, 7.5]);
    expect(await monthSpentUsd(own, store, agents as never, NOW)).toBe(12);
    expect(agents.spend).not.toHaveBeenCalled();
    expect(PmAgentBudgetService.runCapUsd(100, 10, 20)).toBe(5);
    expect(await new PmAgentBudgetService({} as never).sharedRoomUsd(NOW)).toBe(
      Infinity,
    );
    expect(withShared(StrategyBudgetLevel.NORMAL, null, null)).toBe(
      StrategyBudgetLevel.NORMAL,
    );
  });

  it('the Hub works to the total, less what every agent spent', async () => {
    const agents = { spend: async () => ({ committedUsd: 195 }) };
    const spent = await monthSpentUsd(
      shared,
      { spentSince: async () => 1 },
      agents as never,
      NOW,
    );
    expect(spent).toBe(195);
    expect([monthLimitUsd(shared), runCapUsd(shared)]).toEqual([200, 10]);
    expect(runBudget(shared, spent)).toEqual({ budgetUsd: 5 });
    expect(runBudget(shared, 200)).toEqual({ skip: 'budget_spent' });
  });

  it('is set in Settings, within bounds', () => {
    expect(
      patchHubAgentSettings(own, { sharedMonthlyUsd: 200 }).sharedMonthlyUsd,
    ).toBe(200);
    expect(() =>
      patchHubAgentSettings(own, { sharedMonthlyUsd: 1001 }),
    ).toThrow(/budget for every agent/);
  });

  it('the PM Agent stops when there is none left for background work', async () => {
    const budget = new PmAgentBudgetService(
      {} as never,
      { room: async () => 0 } as never,
    );
    const room = await budget.sharedRoomUsd(NOW);
    expect(PmAgentBudgetService.runCapUsd(100, 10, 20, room)).toBe(0);
    expect(PmAgentBudgetService.runCapUsd(100, 10, 20, 2)).toBe(2);
    const state = (sharedRoomUsd?: number) =>
      PmAgentStateService.deriveState({
        settings: { enabled: true, queueCap: 5 },
        running: false,
        occupied: 0,
        spentUsd: 1,
        reservedUsd: 0,
        monthlyBudgetUsd: 100,
        sharedRoomUsd,
      });
    expect(state()).toBe(PmAgentState.IDLE);
    expect(state(room)).toBe(PmAgentState.BUDGET_EXHAUSTED);
  });

  it('the Strategy Agent first drops background work, then stops', () => {
    const { NORMAL, DEGRADED, EXHAUSTED } = StrategyBudgetLevel;
    expect(withShared(NORMAL, 60, 20)).toBe(NORMAL);
    expect(withShared(NORMAL, 30, 0)).toBe(DEGRADED);
    expect(withShared(NORMAL, 0, 0)).toBe(EXHAUSTED);
    expect(withShared(EXHAUSTED, 60, 20)).toBe(EXHAUSTED);
  });
});
