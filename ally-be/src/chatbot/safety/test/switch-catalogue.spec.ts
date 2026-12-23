import {
  SWITCH_CATALOGUE,
  SWITCH_GROUP_TITLES,
  envSwitchState,
} from '../switch-catalogue';
import { SwitchStatesService } from '../switch-states.service';
import {
  OPT_IN_SWITCHES,
  SWITCHES,
  outputScreenEnabled,
  practiceStepEnabled,
  switchFromEnv,
} from '../switches';

// FX21 (TA-9): one place for the switches, and the Launch page's "every switch is on unless a row
// says otherwise" kept true.
describe('switch catalogue', () => {
  const names = SWITCH_CATALOGUE.map((row) => row.name);

  it('lists every switch in code once', () => {
    for (const name of [
      ...Object.values(SWITCHES),
      ...Object.values(OPT_IN_SWITCHES),
    ]) {
      expect(names.filter((n) => n === name)).toEqual([name]);
    }
    expect(new Set(names).size).toBe(names.length);
  });

  it('a switch that is off by default says why', () => {
    for (const row of SWITCH_CATALOGUE.filter((r) => !r.defaultOn)) {
      expect(row.whyOff?.trim()).toBeTruthy();
    }
  });

  it('defaults match the code: SWITCHES on, OPT_IN_SWITCHES off', () => {
    for (const row of SWITCH_CATALOGUE) {
      if ((Object.values(SWITCHES) as string[]).includes(row.name)) {
        expect([row.name, row.defaultOn]).toEqual([row.name, true]);
      }
      if ((Object.values(OPT_IN_SWITCHES) as string[]).includes(row.name)) {
        expect([row.name, row.defaultOn]).toEqual([row.name, false]);
      }
    }
  });

  it('every Good Bots switch is on by default and can still be turned off', () => {
    const goodBots = SWITCH_CATALOGUE.filter((r) => r.group === 'good-bots');
    expect(goodBots.map((r) => r.name)).toEqual(
      expect.arrayContaining([
        'ASSISTANT_CRISIS_FAIL_CLOSED_ENABLED',
        'ASSISTANT_GO_LIVE_OWNER_TEXT_CHECK_ENABLED',
        'ASSISTANT_COPILOT_OWNER_TEXT_CHECK_ENABLED',
        'GOOD_BOTS_OUTPUT_SCREEN_ENABLED',
        'GOOD_BOTS_PRACTICE_STEP_ENABLED',
      ]),
    );
    for (const row of goodBots) {
      expect([row.name, row.defaultOn]).toEqual([row.name, true]);
      expect(envSwitchState(row, {})).toBe(true);
      expect(envSwitchState(row, { [row.name]: 'false' })).toBe(false);
    }
    expect(outputScreenEnabled({})).toBe(true);
    expect(practiceStepEnabled({})).toBe(true);
    expect(
      practiceStepEnabled({ GOOD_BOTS_OUTPUT_SCREEN_ENABLED: 'false' }),
    ).toBe(false);
    expect(switchFromEnv(SWITCHES.crisisFailClosed, {})).toBe(true);
  });

  it('an opt-in switch is on only when set to true', () => {
    const row = SWITCH_CATALOGUE.find(
      (r) => r.name === 'MODEL_ROUTER_ENABLED',
    )!;
    expect(envSwitchState(row, {})).toBe(false);
    expect(envSwitchState(row, { MODEL_ROUTER_ENABLED: 'true' })).toBe(true);
  });

  it('the Launch page gets every group with each switch state, database rows included', async () => {
    const service = new SwitchStatesService({
      find: jest
        .fn()
        .mockResolvedValue([
          { name: 'whatsapp_bot', value: { enabled: true } },
        ]),
    } as never);
    const groups = await service.list({
      GOOD_BOTS_OUTPUT_SCREEN_ENABLED: 'off',
    });
    expect(groups.map((g) => g.title)).toEqual(
      expect.arrayContaining(Object.values(SWITCH_GROUP_TITLES)),
    );
    const all = groups.flatMap((g) => g.switches);
    const find = (name: string) => all.find((s) => s.name === name)!;
    expect(find('GOOD_BOTS_OUTPUT_SCREEN_ENABLED').on).toBe(false);
    expect(find('ASSISTANT_CRISIS_FAIL_CLOSED_ENABLED').on).toBe(true);
    expect(find('whatsapp_bot (enabled)').on).toBe(true);
    // A missing credits row means on.
    expect(find('assistant_credits (enforcement, warningEmails)').on).toBe(
      true,
    );
    expect(all).toHaveLength(SWITCH_CATALOGUE.length);
  });
});
