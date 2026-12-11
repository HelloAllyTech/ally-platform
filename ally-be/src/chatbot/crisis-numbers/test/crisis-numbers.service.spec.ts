import { CrisisNumbersService } from '../crisis-numbers.service';
import {
  CHECK_AGAIN_DAYS,
  CRISIS_NUMBERS,
  daysSince,
  dueForCheck,
} from '../crisis-numbers.registry';

// RX1: these tests pin v1, with the risk policy off, even where the environment turns it on. The
// policy's own behaviour is pinned in `safety/risk/test/risk-engine.spec.ts`.
const RISK_POLICY_SWITCH = process.env.ASSISTANT_RISK_POLICY_V2_ENABLED;
beforeEach(() => {
  delete process.env.ASSISTANT_RISK_POLICY_V2_ENABLED;
});
afterAll(() => {
  if (RISK_POLICY_SWITCH === undefined) {
    delete process.env.ASSISTANT_RISK_POLICY_V2_ENABLED;
  } else {
    process.env.ASSISTANT_RISK_POLICY_V2_ENABLED = RISK_POLICY_SWITCH;
  }
});

const build = ({
  settings = {},
  botSettings = {},
  admin = false,
}: {
  settings?: Record<string, unknown>;
  botSettings?: Record<string, unknown>;
  admin?: boolean;
} = {}) =>
  new CrisisNumbersService(
    {
      findOne: jest.fn(async () => ({ id: 'bot-1', settings: botSettings })),
    } as never,
    {
      getForChatbot: jest.fn(async () => ({
        helplineNumbers: '',
        ...settings,
      })),
    } as never,
    { isPlatformAdmin: jest.fn(async () => admin) } as never,
  );

const checked = new Date(`${CRISIS_NUMBERS[0].lastChecked}T12:00:00Z`);
const later = (days: number) =>
  new Date(checked.getTime() + days * 24 * 60 * 60 * 1000);

describe('CrisisNumbersService (OX1 §6)', () => {
  it('lists Ally’s numbers with their source and last-checked date', async () => {
    const view = await build().forChatbot('bot-1', checked);
    expect(view.numbers.map((n) => n.number)).toEqual(['112', '14416']);
    expect(view.numbers[1]).toMatchObject({
      name: 'Tele-MANAS',
      from: 'ally',
      source: expect.stringContaining('Tele-MANAS'),
      lastChecked: CRISIS_NUMBERS[1].lastChecked,
    });
    expect(view.checkAgainAfterDays).toBe(CHECK_AGAIN_DAYS);
  });

  it('flags a number to check again after 90 days, for Ally admins only', async () => {
    const owner = await build().forChatbot('bot-1', later(CHECK_AGAIN_DAYS));
    expect(owner.numbers[0]).not.toHaveProperty('checkAgainDays');
    const admin = await build({ admin: true }).forChatbot(
      'bot-1',
      later(CHECK_AGAIN_DAYS),
    );
    expect(admin.numbers[0].checkAgainDays).toBe(CHECK_AGAIN_DAYS);
    const fresh = await build({ admin: true }).forChatbot('bot-1', later(89));
    expect(fresh.numbers[0]).not.toHaveProperty('checkAgainDays');
  });

  it('gives no India numbers to an assistant outside India', async () => {
    const view = await build({
      botSettings: { timeZone: 'Europe/London' },
    }).forChatbot('bot-1', checked);
    expect(view.numbers.filter((n) => n.from === 'ally')).toEqual([]);
  });

  it('adds the owner’s confirmed numbers as "confirmed by you"', async () => {
    const view = await build({
      settings: {
        helplineNumbers: 'Sukoon line 98200 12345',
        helplineSource: 'template',
        helplineConfirmedAt: '2026-11-30T10:00:00Z',
      },
    }).forChatbot('bot-1', checked);
    expect(view.numbers.find((n) => n.from === 'owner')).toMatchObject({
      name: 'Sukoon line',
      number: '98200 12345',
      lastChecked: '2026-11-30',
    });
  });

  it('leaves out an owner number not yet confirmed (never in a crisis reply)', async () => {
    const view = await build({
      settings: { helplineNumbers: '98200 12345', helplineSource: 'template' },
    }).forChatbot('bot-1', checked);
    expect(view.numbers.filter((n) => n.from === 'owner')).toEqual([]);
  });

  it('the daily check job names the numbers due a re-check', () => {
    expect(build().checkDue(later(10))).toEqual([]);
    expect(build().checkDue(later(CHECK_AGAIN_DAYS))).toHaveLength(2);
    expect(dueForCheck(later(CHECK_AGAIN_DAYS - 1))).toEqual([]);
    expect(daysSince('not a date')).toBe(Number.POSITIVE_INFINITY);
  });
});
