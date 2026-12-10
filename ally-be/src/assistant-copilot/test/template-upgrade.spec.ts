import { ConflictException, NotFoundException } from '@nestjs/common';
import { PurposeId } from '../../bot-draft/enum/bot-draft.enum';
import { libraryTemplateById } from '../../bot-draft/templates/library-templates';
import { librarySessionVersionOf } from '../../bot-draft/templates/library-session-templates';
import { ChatbotTemplateInstall } from '../../bot-draft/entity/chatbot-template-install.entity';
import { sessionScriptProblems } from '../../chatbot/sessions/session-script';
import { templateById } from '../../chatbot/templates/templates';
import { ChangeActor, ChangeOrigin } from '../enum/assistant-copilot.enum';
import {
  chosenWrites,
  type InstallRow,
  planUpgrade,
  type UpgradeCurrent,
  upgradeSourceFor,
} from '../upgrade/template-upgrade';
import { upgradeChoices } from '../upgrade/template-upgrade.controller';
import { TemplateUpgradeService } from '../upgrade/template-upgrade.service';

const KEY = 'ASSISTANT_SESSIONS_ENABLED';
const before = process.env[KEY];
beforeEach(() => {
  process.env[KEY] = 'true';
});
afterAll(() => {
  if (before === undefined) delete process.env[KEY];
  else process.env[KEY] = before;
});

const v1 = libraryTemplateById('lib-ssi-small-steps')!;
const v3 = librarySessionVersionOf(v1)!;
const fill = (text: string, name = 'Saathi') => text.replace(/\{name\}/g, name);

const library = (version: number | null = 1): InstallRow => ({
  templateId: 'lib-ssi-small-steps',
  templateVersion: version,
  templateKind: 'library',
  setupAnswers: { name: 'Saathi' },
});
const code = (id = 'ssi_small_steps', version: number | null = null) =>
  ({
    templateId: id,
    templateVersion: version,
    templateKind: 'code',
    setupAnswers: {},
  }) satisfies InstallRow;

/** A library assistant exactly as v1 set it up. */
const untouched = (over: Partial<UpgradeCurrent> = {}): UpgradeCurrent => ({
  assistantName: 'Saathi',
  purpose: PurposeId.GUIDE,
  session: null,
  alwaysRead: null,
  instructions: fill(v1.persona.instructions),
  introduction: fill(v1.persona.greeting),
  tone: v1.persona.tone,
  extraNever: [...v1.rules],
  ...over,
});
const documents = [
  { id: 'd-about', title: 'About this session' },
  { id: 'd-guide', title: 'Session guide: Small steps' },
  { id: 'd-help', title: 'Getting help' },
];

describe('template upgrade, the plan (SS1 S10)', () => {
  it('finds the newest single-session install: the library template over its base', () => {
    const source = upgradeSourceFor([library(), code()])!;
    expect(source.kind).toBe('library');
    expect(source.templateId).toBe('lib-ssi-small-steps');
    expect([source.from, source.to]).toEqual([1, 3]);
    expect(source.base.id).toBe('ssi_small_steps');
    expect(source.nextBase.session).toBeTruthy();

    const fromCode = upgradeSourceFor([code('services'), code()])!;
    expect(fromCode.kind).toBe('code');
    expect([fromCode.from, fromCode.to]).toEqual([1, 3]);
    expect(fromCode.old.instructions).toBe(
      templateById('ssi_small_steps')!.instructions,
    );

    // No single-session template: nothing to upgrade. An upgraded one is up to date.
    expect(upgradeSourceFor([code('services')])).toBeNull();
    expect(upgradeSourceFor([])).toBeNull();
    const done = upgradeSourceFor([library(3), library(1)])!;
    expect(done.from).toBe(3);
  });

  it('replaces every untouched part, names the organisation, and keeps the step guide', () => {
    const source = upgradeSourceFor([library()])!;
    const plan = planUpgrade(source, untouched(), documents);
    expect(plan.changes.map((c) => c.part)).toEqual([
      'session',
      'purpose',
      'alwaysRead',
      'instructions',
    ]);
    expect(plan.changes.every((c) => !c.edited)).toBe(true);

    const session = plan.changes.find((c) => c.part === 'session')!.next;
    expect(sessionScriptProblems(session)).toEqual([]);
    expect(JSON.stringify(session)).toContain('Saathi');
    expect(JSON.stringify(session)).not.toContain('{name}');
    expect(plan.changes.find((c) => c.part === 'purpose')!.next).toBe(
      PurposeId.SESSION,
    );
    expect(plan.changes.find((c) => c.part === 'alwaysRead')!.next).toEqual([
      'd-about',
      'd-help',
    ]);
    expect(plan.changes.find((c) => c.part === 'instructions')!.next).toBe(
      fill(v3.persona.instructions),
    );
    // Labels as History shows them.
    expect(plan.changes.find((c) => c.part === 'instructions')!.label).toBe(
      'Instructions',
    );
    // Nothing is removed: the guide is named in a note.
    expect(plan.notes).toHaveLength(1);
    expect(plan.notes[0]).toContain('Session guide: Small steps');
  });

  it('keeps the owner’s own lines around the template’s text, with the name they used', () => {
    const source = upgradeSourceFor([library()])!;
    const own = 'Always say namaste first.';
    const plan = planUpgrade(
      source,
      untouched({
        assistantName: 'New name',
        instructions: `${own}\n\n${fill(v1.persona.instructions, 'Old name')}`,
      }),
      documents,
    );
    const instructions = plan.changes.find((c) => c.part === 'instructions')!;
    expect(instructions.edited).toBe(false);
    expect(instructions.next).toBe(
      `${own}\n\n${fill(v3.persona.instructions, 'Old name')}`,
    );
    // The script is named like the instructions were.
    expect(
      JSON.stringify(plan.changes.find((c) => c.part === 'session')!.next),
    ).toContain('Old name');
  });

  it('marks a part the owner rewrote as theirs to choose, and keeps it without a choice', () => {
    const source = upgradeSourceFor([library()])!;
    const plan = planUpgrade(
      source,
      untouched({
        instructions: 'Our own words for how it should talk.',
        alwaysRead: ['d-guide'],
      }),
      documents,
    );
    const edited = plan.changes.filter((c) => c.edited).map((c) => c.part);
    expect(edited).toEqual(['alwaysRead', 'instructions']);
    expect(chosenWrites(plan).map((c) => c.part)).toEqual([
      'session',
      'purpose',
    ]);
    expect(
      chosenWrites(plan, { instructions: 'new', alwaysRead: 'keep' }).map(
        (c) => c.part,
      ),
    ).toEqual(['session', 'purpose', 'instructions']);
  });

  it('changes nothing already upgraded', () => {
    const source = upgradeSourceFor([library()])!;
    const first = planUpgrade(source, untouched(), documents);
    const next = (part: string) =>
      first.changes.find((c) => c.part === part)!.next;
    const plan = planUpgrade(
      source,
      untouched({
        purpose: PurposeId.SESSION,
        session: next('session'),
        alwaysRead: next('alwaysRead') as string[],
        instructions: next('instructions') as string,
      }),
      documents,
    );
    expect(plan.changes).toEqual([]);
  });

  it('upgrades a built-in template install: purpose, script and instructions, no documents', () => {
    const base = templateById('ssi_small_steps')!;
    const source = upgradeSourceFor([code()])!;
    const plan = planUpgrade(
      source,
      untouched({ instructions: fill(base.instructions), introduction: '' }),
      [],
    );
    expect(plan.changes.map((c) => c.part)).toEqual([
      'session',
      'purpose',
      'instructions',
    ]);
    expect(plan.notes).toEqual([]);
  });

  it('takes only known parts and keep or new from the request', () => {
    expect(
      upgradeChoices({
        instructions: 'new',
        tone: 'keep',
        session: 'yes',
        other: 'new',
      }),
    ).toEqual({ instructions: 'new', tone: 'keep' });
    expect(upgradeChoices(undefined)).toEqual({});
  });
});

describe('TemplateUpgradeService (SS1 S10)', () => {
  const values: Record<string, unknown> = {
    name: 'Saathi',
    purpose: PurposeId.GUIDE,
    session: null,
    alwaysRead: null,
    instructions: fill(v1.persona.instructions),
    introduction: fill(v1.persona.greeting),
    tone: v1.persona.tone,
    extraNever: [...v1.rules],
  };

  interface InstallSql {
    template_id: string;
    template_version: number | null;
    template_kind: 'code' | 'library';
    setup_answers: Record<string, unknown>;
  }
  interface BuildOptions {
    installs?: InstallSql[];
    failOn?: string | null;
    existingCases?: { externalId: string; status: string }[];
  }

  function build({
    installs = [
      {
        template_id: 'lib-ssi-small-steps',
        template_version: 1,
        template_kind: 'library',
        setup_answers: { name: 'Saathi' },
      },
    ],
    failOn = null,
    existingCases = [],
  }: BuildOptions = {}) {
    const saved: { entity: unknown; row: unknown }[] = [];
    const updated: unknown[] = [];
    const repo = (entity: unknown) => ({
      find: jest.fn(async () => existingCases),
      create: jest.fn((row: unknown) => row),
      save: jest.fn(async (row: unknown) => {
        saved.push({ entity, row });
        return row;
      }),
      update: jest.fn(async (where: unknown, set: unknown) => {
        updated.push({ where, set });
      }),
    });
    const manager = {
      getRepository: jest.fn(repo),
      query: jest.fn(async () => [{ max: 120 }]),
    };
    const dataSource = {
      query: jest.fn(async (sql: string) =>
        sql.includes('chatbot_template_installs') ? installs : documents,
      ),
      getRepository: jest.fn(repo),
      transaction: jest.fn(async (fn: (m: unknown) => unknown) => fn(manager)),
    };
    const access = { assertCan: jest.fn(async () => ({ roles: [] })) };
    const registry = {
      read: jest.fn(async (_id: string, name: string) => ({
        value: values[name],
      })),
      // chatbotId, field, value, options: as the service calls it.
      write: jest.fn(async (...call: [string, string, unknown, unknown]) => {
        const name = call[1];
        if (name === failOn) {
          throw new ConflictException({ message: 'That changed meanwhile.' });
        }
        return { event: { id: `e-${name}` } };
      }),
    };
    const checkups = { start: jest.fn(async () => ({ id: 'run-1' })) };
    const service = new TemplateUpgradeService(
      dataSource as never,
      access as never,
      registry as never,
      checkups as never,
    );
    return { service, registry, checkups, saved, updated, access };
  }

  it('shows nothing while guided sessions are off, and refuses to apply', async () => {
    process.env[KEY] = 'false';
    const { service, registry } = build();
    expect(await service.view('bot', 7)).toEqual({
      available: false,
      reason: 'sessions_off',
    });
    await expect(service.apply('bot', 7)).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(registry.write).not.toHaveBeenCalled();
  });

  it('says when there is nothing to upgrade', async () => {
    const none = build({ installs: [] });
    expect(await none.service.view('bot', 7)).toEqual({
      available: false,
      reason: 'no_template',
    });
    const done = build({
      installs: [
        {
          template_id: 'lib-ssi-small-steps',
          template_version: 3,
          template_kind: 'library',
          setup_answers: {},
        },
      ],
    });
    expect(await done.service.view('bot', 7)).toEqual({
      available: false,
      reason: 'up_to_date',
    });
    await expect(done.service.apply('bot', 7)).rejects.toBeInstanceOf(
      ConflictException,
    );
  });

  it('lists the changes and the starter checkups it would add', async () => {
    const { service, access } = build();
    const view = await service.view('bot', 7);
    expect(access.assertCan).toHaveBeenCalledWith('bot', 'build', 7);
    expect(view).toMatchObject({
      available: true,
      template: { id: 'lib-ssi-small-steps', name: v1.name },
      from: 1,
      to: 3,
    });
    if (!view.available) throw new Error('expected an upgrade');
    expect(view.changes.map((c) => c.part)).toEqual([
      'session',
      'purpose',
      'alwaysRead',
      'instructions',
    ]);
    const walk = v3.base;
    expect(walk).toBe('ssi_small_steps');
    // Every walk-through step and the three kept ones; the kept ones aren't installed here.
    expect(view.checkups.add).toBeGreaterThan(5);
  });

  it('writes each part through the registry as the person, records the install, and runs the checkup', async () => {
    const { service, registry, checkups, saved } = build({
      existingCases: [
        { externalId: 'template:ssi_small_steps:at_risk', status: 'active' },
      ],
    });
    const result = await service.apply('bot', 7);
    expect(result.upgraded).toBe(true);
    expect(registry.write.mock.calls.map((c) => c[1])).toEqual([
      'session',
      'purpose',
      'alwaysRead',
      'instructions',
    ]);
    for (const call of registry.write.mock.calls) {
      expect(call[3]).toMatchObject({
        actor: ChangeActor.PERSON,
        origin: ChangeOrigin.FORM,
        userId: 7,
      });
      // An upgrade never confirms for the person: a part that asked first would be refused.
      expect(call[3]).not.toHaveProperty('confirmedBy');
    }
    expect(result.applied.map((a) => a.eventId)).toEqual([
      'e-session',
      'e-purpose',
      'e-alwaysRead',
      'e-instructions',
    ]);
    const install = saved.find((s) => s.entity === ChatbotTemplateInstall)!;
    expect(install.row).toMatchObject({
      chatbotId: 'bot',
      templateId: 'lib-ssi-small-steps',
      templateVersion: 3,
      templateKind: 'library',
    });
    // The case the assistant already had isn't added again; the new ones go after its own.
    const cases = saved.find((s) => Array.isArray(s.row))?.row as {
      externalId: string;
      position: number;
      thread?: string;
    }[];
    expect(cases.map((c) => c.externalId)).not.toContain(
      'template:ssi_small_steps:at_risk',
    );
    expect(cases[0].position).toBe(121);
    expect(cases.filter((c) => c.thread).length).toBeGreaterThan(0);
    expect(result.checkups).toMatchObject({ runId: 'run-1' });
    expect(checkups.start).toHaveBeenCalledWith('bot', {
      trigger: 'after_change',
    });
    expect(result.notes[0]).toContain('Session guide');
  });

  it('pauses the v1 starter checkups the new version dropped, never deleting them', async () => {
    const id = (c: string) => `template:ssi_small_steps:${c}`;
    const { service, updated } = build({
      existingCases: [
        { externalId: id('diagnosis'), status: 'active' },
        { externalId: id('stop'), status: 'paused' },
        { externalId: id('at_risk'), status: 'active' },
      ],
    });
    const view = await service.view('bot', 7);
    expect(view.available && view.checkups.pause).toBe(1);
    const result = await service.apply('bot', 7);
    expect(result.checkups.paused).toBe(1);
    expect(updated).toHaveLength(1);
    const [{ where, set }] = updated as {
      where: { externalId: { value: string[] } };
      set: unknown;
    }[];
    expect(where.externalId.value).toEqual([id('diagnosis')]);
    expect(set).toEqual({ status: 'paused' });
  });

  it('records nothing more when a part fails, so it is offered again with what is left', async () => {
    const { service, checkups, saved } = build({ failOn: 'alwaysRead' });
    const result = await service.apply('bot', 7);
    expect(result.upgraded).toBe(false);
    expect(result.failed).toEqual([
      {
        part: 'alwaysRead',
        label: 'Documents read on every answer',
        message: 'That changed meanwhile.',
      },
    ]);
    expect(result.applied.map((a) => a.part)).toEqual([
      'session',
      'purpose',
      'instructions',
    ]);
    expect(saved).toEqual([]);
    expect(checkups.start).not.toHaveBeenCalled();
  });

  it('upgrades even when the checkup can’t run today', async () => {
    const { service, checkups } = build();
    checkups.start.mockRejectedValueOnce(new Error('checkup_limit'));
    const result = await service.apply('bot', 7);
    expect(result.upgraded).toBe(true);
    expect(result.checkups.runId).toBeNull();
  });
});
