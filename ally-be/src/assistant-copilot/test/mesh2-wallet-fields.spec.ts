import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { BotWalletFieldsService } from '../../billing/service/bot-wallet-fields.service';
import { builderFeatures } from '../config/capability-guide';
import {
  availableConfigFields,
  configField,
  isOutsideStaged,
  needsConfirm,
} from '../config/config-fields';
import { toolForField } from '../config/grouped-tools';
import { batchFieldNames } from '../service/assistant-copilot-tools.service';
import { ConfigRegistryService } from '../service/config-registry.service';

/**
 * MESH2: a bot's AI and costs through the copilot (OX1 change cards). Hidden while
 * `MESH_WALLET_ENABLED` is off; every change is a confirm card; a limit is never on a batch card;
 * only the creator writes them, and only the creator sees the limits' amounts.
 */

const FIELDS = [
  'privacyLevel',
  'modelChoice',
  'botMonthlyCap',
  'conversationCap',
];
const ON = { MESH_WALLET_ENABLED: 'true' };

const withEnv = <T>(env: Record<string, string>, run: () => T): T => {
  const before = { ...process.env };
  Object.assign(process.env, env);
  try {
    return run();
  } finally {
    for (const key of Object.keys(env)) delete process.env[key];
    Object.assign(process.env, before);
  }
};

describe('MESH2 copilot fields', () => {
  it('are offered only while the wallet is on (off is exactly today)', () => {
    expect(builderFeatures({})).not.toHaveProperty('wallet');
    const off = availableConfigFields(builderFeatures({})).map((f) => f.name);
    const on = availableConfigFields(builderFeatures(ON)).map((f) => f.name);
    for (const name of FIELDS) {
      expect(off).not.toContain(name);
      expect(on).toContain(name);
    }
  });

  it('always need a confirm card, and live they wait for Apply', () => {
    for (const name of FIELDS) {
      const field = configField(name)!;
      expect([name, needsConfirm(field, false)]).toEqual([name, true]);
      expect([name, isOutsideStaged(field)]).toEqual([name, true]);
      expect(toolForField(name)?.name).toBe('set_ai_and_costs');
    }
  });

  it('never puts a limit on a batch card', () => {
    const batch = withEnv(ON, () => batchFieldNames());
    expect(batch).toContain('privacyLevel');
    expect(batch).toContain('modelChoice');
    expect(batch).not.toContain('botMonthlyCap');
    expect(batch).not.toContain('conversationCap');
  });

  it('keeps the limits out of the History in numbers (secret)', () => {
    expect(configField('botMonthlyCap')!.secret).toBe(true);
    expect(configField('conversationCap')!.secret).toBe(true);
    expect(configField('privacyLevel')!.secret).toBeUndefined();
  });
});

describe('BotWalletFieldsService', () => {
  const CREATOR = 7;
  const make = () => {
    const query = jest.fn().mockResolvedValue([{ created_by: CREATOR }]);
    const wallet = {
      enabled: () => true,
      setCap: jest.fn().mockResolvedValue(undefined),
      botCaps: jest.fn().mockResolvedValue({
        month: { capMicros: 20_000_000, usedMicros: 0, periodStart: null },
        conversation: { capMicros: null, hintMicros: 500_000 },
        timeZone: null,
      }),
    };
    const ai = {
      set: jest.fn().mockResolvedValue({}),
      view: jest.fn().mockResolvedValue({
        privacy: 'strict',
        modelChoice: { mode: 'standard', groups: {} },
      }),
    };
    const moduleRef = { get: () => ai };
    const service = new BotWalletFieldsService(
      { query } as never,
      wallet as never,
      moduleRef as never,
    );
    return { service, wallet, ai };
  };

  it('reads the limits in dollars', async () => {
    const { service } = make();
    expect(await service.values('b1')).toEqual({
      privacyLevel: 'strict',
      modelChoice: { mode: 'standard', groups: {} },
      botMonthlyCap: 20,
      conversationCap: null,
    });
  });

  it('lets only the creator write, through the screen’s own services', async () => {
    const { service, wallet, ai } = make();
    await expect(service.write('b1', 'botMonthlyCap', 30, 99)).rejects.toThrow(
      ForbiddenException,
    );
    expect(wallet.setCap).not.toHaveBeenCalled();
    await service.write('b1', 'botMonthlyCap', '$30', CREATOR);
    expect(wallet.setCap).toHaveBeenCalledWith(
      'bot',
      'b1',
      'month',
      30,
      CREATOR,
    );
    await service.write('b1', 'conversationCap', null, CREATOR);
    expect(wallet.setCap).toHaveBeenLastCalledWith(
      'bot',
      'b1',
      'conversation',
      null,
      CREATOR,
    );
    await service.write(
      'b1',
      'modelChoice',
      { mode: 'own', groups: { answering: 'openai/gpt-5.4-mini' } },
      CREATOR,
    );
    expect(ai.set).toHaveBeenCalledWith(
      'b1',
      {
        modelChoice: {
          mode: 'own',
          groups: { answering: 'openai/gpt-5.4-mini' },
        },
      },
      CREATOR,
    );
  });

  it('never ticks the Open warning for the person (the screen does)', async () => {
    const { service, ai } = make();
    ai.set.mockRejectedValueOnce(
      new BadRequestException('Tick the warning to choose Open.'),
    );
    await expect(
      service.write('b1', 'privacyLevel', 'open', CREATOR),
    ).rejects.toThrow('Tick the warning to choose Open.');
    expect(ai.set).toHaveBeenCalledWith(
      'b1',
      { privacyLevel: 'open', acceptOpenWarning: false },
      CREATOR,
    );
  });
});

describe('ConfigRegistryService: the wallet source', () => {
  const wallet = {
    values: jest.fn().mockResolvedValue({
      privacyLevel: 'strict',
      modelChoice: { mode: 'standard', groups: {} },
      botMonthlyCap: 20,
      conversationCap: 0.5,
    }),
    isCreator: jest.fn(async (_id: string, user: number) => user === 7),
  };
  // Only the module lookup (the last argument) is used by `withWallet`.
  const none = undefined as never;
  const registry = new ConfigRegistryService(
    none,
    none,
    none,
    none,
    none,
    none,
    none,
    none,
    none,
    none,
    none,
    { get: () => wallet } as never,
  );
  const read = (viewer?: number) =>
    withEnv(ON, () =>
      (
        registry as unknown as {
          withWallet: (
            id: string,
            f: Record<string, unknown>,
            v?: number,
          ) => Promise<Record<string, { value: unknown }>>;
        }
      ).withWallet('b1', {}, viewer),
    );

  it('shows the creator the amounts', async () => {
    const values = await read(7);
    expect(values['wallet:botMonthlyCap'].value).toBe(20);
    expect(values['wallet:conversationCap'].value).toBe(0.5);
  });

  it('shows anyone else no amounts, but the privacy and models', async () => {
    const values = await read(42);
    expect(values['wallet:botMonthlyCap'].value).toBeNull();
    expect(values['wallet:conversationCap'].value).toBeNull();
    expect(values['wallet:privacyLevel'].value).toBe('strict');
  });

  it('reads nothing while the wallet is off', async () => {
    const values = await (
      registry as unknown as {
        withWallet: (id: string, f: Record<string, unknown>) => Promise<object>;
      }
    ).withWallet('b1', { other: { value: 1, version: 'x' } });
    expect(values).toEqual({ other: { value: 1, version: 'x' } });
  });
});
