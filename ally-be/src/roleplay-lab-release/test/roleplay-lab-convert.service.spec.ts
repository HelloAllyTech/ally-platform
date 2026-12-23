import { BadRequestException, ConflictException } from '@nestjs/common';
import { ScenarioEngine } from 'src/learn/enum/scenario-engine.enum';
import { ScenarioStatus } from 'src/learn/type/scenario.type';
import { RoleplayLabConvertService } from '../service/roleplay-lab-convert.service';

const handover = {
  id: 'arjun-laid-off',
  code: 'LAB-002',
  version: '0.4.1',
  title: 'Arjun, laid off',
  summary: 'A laid-off engineer calls a helpline.',
  brief: 'Arjun called the helpline from a park.',
  setting: 'phone',
  languages: ['en'],
  focusSkills: ['MS-08', 'MS-10'],
  character: 'Arjun',
  about: 'Arjun, a 34-year-old software engineer in Bengaluru',
  openingLine: 'Hi... is this the helpline?',
  instructions: 'You are Arjun, in a live phone call.',
  voice: { gender: 'male' as const, googleSpeaker: 'Schedar' },
  chosenVoiceId: null,
};

const build = (
  overrides: {
    release?: any;
    scenario?: any;
    competencies?: any[];
    claimLost?: boolean;
    releaseChanged?: boolean;
  } = {},
) => {
  const release = overrides.release ?? {
    id: 'rel-1',
    scenarioId: 12,
    roleplayId: 'arjun-laid-off',
    roleplayCode: 'LAB-002',
    status: 'released',
  };
  const scenario = overrides.scenario ?? {
    id: 12,
    title: 'Arjun, laid off',
    description: 'A laid-off engineer calls a helpline.',
    engine: ScenarioEngine.ROLEPLAY_LAB,
    metadata: {
      labRoleplay: { id: 'arjun-laid-off', code: 'LAB-002' },
      feedbackTabs: { debrief: true },
    },
  };
  const competencies = overrides.competencies ?? [
    { id: 'c-family', name: 'Involvement of Family & Significant Others' },
  ];
  const scenarioUpdates: any[] = [];
  const txUpdates: Record<string, any[]> = {
    Scenarios: [],
    RoleplayLabRelease: [],
  };
  const events: any[] = [];
  const repoFor = (entity: any) => {
    const name = entity.name;
    return {
      findOne: jest.fn(async () => ({
        ...scenario,
        metadata: { ...scenario.metadata, languageVoices: { '1': 'in-m' } },
      })),
      update: jest.fn(async (_id: any, patch: any) => {
        txUpdates[name]?.push(patch);
        // A Lab withdraw that landed during the conversion: the release is no longer released.
        return {
          affected:
            overrides.releaseChanged && name === 'RoleplayLabRelease' ? 0 : 1,
        };
      }),
      create: jest.fn((row: any) => row),
      save: jest.fn(async (row: any) => events.push(row)),
    };
  };
  const qb: any = {
    where: jest.fn(() => qb),
    andWhere: jest.fn(() => qb),
    getMany: jest.fn(async () => competencies),
  };
  const scenarioService = {
    getScenarioVoiceLanguagesForAdmin: jest.fn(async () => [
      {
        language_id: 1,
        value: 'en-IN',
        label: 'English (India)',
        translationCode: 'en',
        voices: [{ id: 'in-m', name: 'Rahul', gender: 'male' }],
      },
    ]),
    updateScenario: jest.fn(async () => true),
  };
  let transactionError: Error | null = null;
  const failTransaction = () => {
    transactionError = new Error('violates check constraint');
  };
  const covers = { sync: jest.fn(async () => null) };
  const service = new RoleplayLabConvertService(
    {
      transaction: async (fn: any) => {
        if (transactionError) throw transactionError;
        return fn({ getRepository: repoFor });
      },
    } as any,
    { findOne: jest.fn(async () => release) } as any,
    {
      findOne: jest.fn(async () => scenario),
      update: jest.fn(async (_id: any, patch: any) => {
        scenarioUpdates.push(patch);
        // Another conversion flipped the engine first.
        return { affected: overrides.claimLost ? 0 : 1 };
      }),
    } as any,
    { createQueryBuilder: jest.fn(() => qb) } as any,
    { handover: jest.fn(async () => handover) } as any,
    scenarioService as any,
    { forget: jest.fn(async () => undefined) } as any,
    covers as any,
  );
  return {
    service,
    covers,
    scenarioService,
    scenarioUpdates,
    txUpdates,
    events,
    failTransaction,
  };
};

describe('RoleplayLabConvertService', () => {
  it("gives a roleplay with no cover the Lab's portrait", async () => {
    const { service, covers } = build();
    await service.convert(7, 12);
    expect(covers.sync).toHaveBeenCalledWith(
      12,
      'arjun-laid-off',
      expect.anything(),
    );
  });

  it('keeps a cover the roleplay already has', async () => {
    const { service, covers } = build({
      scenario: {
        id: 12,
        title: 'Arjun, laid off',
        description: 'A laid-off engineer calls a helpline.',
        engine: ScenarioEngine.ROLEPLAY_LAB,
        coverImageUrl: 'https://example.com/arjun.webp',
        metadata: {
          labRoleplay: { id: 'arjun-laid-off', code: 'LAB-002' },
          feedbackTabs: { debrief: true },
        },
      },
    });
    await service.convert(7, 12);
    expect(covers.sync).not.toHaveBeenCalled();
  });

  it('gives no cover when the conversion is undone', async () => {
    const { service, covers } = build({ releaseChanged: true });
    await expect(service.convert(7, 12)).rejects.toThrow('changed in the Lab');
    expect(covers.sync).not.toHaveBeenCalled();
  });

  it('refuses a second conversion running at the same time, without touching the roleplay', async () => {
    const { service, scenarioService } = build({ claimLost: true });
    await expect(service.convert(7, 12)).rejects.toThrow(
      'already a normal roleplay',
    );
    expect(scenarioService.updateScenario).not.toHaveBeenCalled();
  });

  it('is undone when the Lab withdrew the roleplay while it was converting', async () => {
    const { service, scenarioUpdates } = build({ releaseChanged: true });
    await expect(service.convert(7, 12)).rejects.toThrow('changed in the Lab');
    expect(scenarioUpdates[scenarioUpdates.length - 1]).toMatchObject({
      engine: ScenarioEngine.ROLEPLAY_LAB,
    });
  });

  it('fills the normal fields from the Lab, keeps it live and marks the release converted', async () => {
    const { service, scenarioService, scenarioUpdates, txUpdates, events } =
      build();
    await expect(service.convert(7, 12)).resolves.toEqual({ scenarioId: 12 });

    expect(scenarioUpdates[0]).toEqual({ engine: ScenarioEngine.SIMULATION });
    const [id, dto, actor] = scenarioService.updateScenario.mock
      .calls[0] as any[];
    expect(id).toBe(12);
    expect(actor).toBe(7);
    expect(dto).toMatchObject({
      status: ScenarioStatus.ACTIVE,
      prompt: handover.instructions,
      name: 'Arjun',
      age: 34,
      gender: 'male',
      openingStatements: [handover.openingLine],
      languageVoices: { '1': 'in-m' },
      competencyId: 'c-family',
      competencyIds: ['c-family'],
      feedbackTabs: { debrief: true },
    });

    const metadata = txUpdates.Scenarios[0].metadata;
    expect(metadata.labRoleplay).toBeUndefined();
    expect(metadata.convertedFromLab).toMatchObject({
      roleplayId: 'arjun-laid-off',
      code: 'LAB-002',
    });
    expect(txUpdates.RoleplayLabRelease[0]).toEqual({ status: 'converted' });
    expect(events[0]).toMatchObject({
      action: 'converted',
      scenarioId: 12,
      actorId: 7,
    });
  });

  it('puts the Lab roleplay back exactly when the Studio update fails', async () => {
    const { service, scenarioService, scenarioUpdates } = build();
    scenarioService.updateScenario.mockRejectedValueOnce(new Error('nope'));
    await expect(service.convert(7, 12)).rejects.toThrow('nope');
    expect(scenarioUpdates[0]).toEqual({ engine: ScenarioEngine.SIMULATION });
    expect(scenarioUpdates[1]).toMatchObject({
      engine: ScenarioEngine.ROLEPLAY_LAB,
      metadata: { labRoleplay: { id: 'arjun-laid-off', code: 'LAB-002' } },
    });
  });

  it('puts the Lab roleplay back when marking the release fails after the fields were written', async () => {
    const { service, scenarioService, scenarioUpdates, failTransaction } =
      build();
    failTransaction();
    await expect(service.convert(7, 12)).rejects.toThrow('check constraint');
    expect(scenarioService.updateScenario).toHaveBeenCalled();
    expect(scenarioUpdates[1]).toMatchObject({
      engine: ScenarioEngine.ROLEPLAY_LAB,
      metadata: { labRoleplay: { id: 'arjun-laid-off', code: 'LAB-002' } },
    });
  });

  it('refuses a roleplay already converted, or withdrawn', async () => {
    const converted = build({
      release: {
        id: 'r',
        scenarioId: 12,
        roleplayId: 'x',
        status: 'converted',
      },
    });
    await expect(converted.service.convert(7, 12)).rejects.toBeInstanceOf(
      ConflictException,
    );
    const withdrawn = build({
      release: {
        id: 'r',
        scenarioId: 12,
        roleplayId: 'x',
        status: 'withdrawn',
      },
    });
    await expect(withdrawn.service.convert(7, 12)).rejects.toBeInstanceOf(
      ConflictException,
    );
  });

  it('refuses when no skill matches a library competency', async () => {
    const { service, scenarioService } = build({ competencies: [] });
    await expect(service.convert(7, 12)).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(scenarioService.updateScenario).not.toHaveBeenCalled();
  });

  it('shows what the Lab built, with the competency each skill maps to', async () => {
    const { service } = build();
    const details = await service.details(12);
    expect(details).toMatchObject({
      code: 'LAB-002',
      character: 'Arjun',
      openingLine: handover.openingLine,
      brief: handover.brief,
      status: 'released',
    });
    expect(details.focusSkills).toEqual([
      { code: 'MS-08', competency: null },
      {
        code: 'MS-10',
        competency: 'Involvement of Family & Significant Others',
      },
    ]);
  });
});
