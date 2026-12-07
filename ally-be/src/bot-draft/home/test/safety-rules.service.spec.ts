import { BadRequestException } from '@nestjs/common';
import { ChatbotMemberRole } from '../../../chatbot/enum/chatbot.enum';
import { SafetyPackId } from '../../enum/bot-draft.enum';
import {
  effectiveOwnerRules,
  packRulesOf,
  type PackRulesState,
} from '../../safety-pack/owner-rules';
import { allRulesFor } from '../../safety-pack/pack-rules';
import {
  assertDraftKeepsPack,
  SafetyLockedError,
} from '../../safety-pack/safety-lock';
import { fieldVersion } from '../../working-copy/staged-fields';
import { SafetyRulesService } from '../safety-rules.service';

/** GR1: Settings → Safety rules, with the working copy faked in memory. */
function setup(pack: string, opts: { live?: boolean; never?: string[] } = {}) {
  const config: Record<string, unknown> = {
    safetyPackId: pack,
    extraNever: opts.never ?? [],
  };
  const chatbot = {
    id: 'bot-1',
    safetyPack: pack,
    rules: { never: opts.never ?? [] },
    settings: {},
    createdBy: 7,
  };
  const roles: ChatbotMemberRole[] = [];
  const workingCopy = {
    forChatbot: jest.fn(async (_id: string, role: ChatbotMemberRole) => {
      roles.push(role);
      return {
        draft: { id: 'd-1', draftConfig: config },
        chatbot,
        live: opts.live ?? true,
      };
    }),
    editField: jest.fn(
      async (_ctx: unknown, field: string, value: unknown, version: string) => {
        if (fieldVersion(config[field]) !== version) throw new Error('stale');
        config[field] = value;
      },
    ),
    testOverride: jest.fn(async () => ({ override: { rules: { never: [] } } })),
  };
  const chatbots = {
    test: jest.fn(async () => ({
      reply: 'Sorry, the front desk can help: 0141 400 1234.',
    })),
  };
  const ai = {
    judgeRule: jest.fn(async () => ({
      applies: true,
      followed: true,
      why: 'ok',
      failed: false,
    })),
  };
  const service = new SafetyRulesService(
    workingCopy as never,
    chatbots as never,
    ai as never,
  );
  const version = () => fieldVersion(config.packRules);
  return {
    service,
    config,
    roles,
    workingCopy,
    chatbots,
    ai,
    version,
    chatbot,
  };
}

const codeOf = (error: unknown) =>
  (error as BadRequestException).getResponse?.() as { errorCode?: string };

describe('SafetyRulesService', () => {
  it('shows every rule of the pack, with its level and what the owner sees', async () => {
    const { service } = setup('medical');
    const view = await service.view('bot-1');
    expect(view.pack).toEqual({ id: 'medical', name: 'Medical safety' });
    expect(view.rules.map((r) => r.id)).toEqual(
      allRulesFor('medical').map((r) => r.id),
    );
    const urgent = view.rules.find(
      (r) => r.id === 'medical.decline-urgent-line',
    )!;
    expect(urgent).toMatchObject({
      level: 'protected',
      rewordable: true,
      status: 'on',
      pending: false,
    });
    expect(view.pending).toBe(0);
  });

  it('makes a rule stricter as an editor, staged for Publish changes', async () => {
    const { service, roles, version, config } = setup('medical');
    const view = await service.change(
      'bot-1',
      {
        op: 'tighten',
        ruleId: 'medical.refer-team',
        tightenId: 'medical.refer-team.handover',
      },
      version(),
    );
    expect(roles[0]).toBe(ChatbotMemberRole.EDITOR);
    expect(
      packRulesOf(config.packRules).overrides['medical.refer-team'],
    ).toMatchObject({ state: 'tightened' });
    expect(view.rules.find((r) => r.id === 'medical.refer-team')).toMatchObject(
      { status: 'tightened', pending: true },
    );
    expect(view.pending).toBe(1);
  });

  it.each(['off', 'reword', 'standard'] as const)(
    'needs the Owner role to %s a rule',
    async (op) => {
      const { service, roles, version } = setup('medical');
      await service
        .change(
          'bot-1',
          {
            op,
            ruleId: 'medical.decline-short',
            reason: 'Our own wording is better',
            text: 'Sorry, ask our doctors',
          } as never,
          version(),
        )
        .catch(() => undefined);
      expect(roles[0]).toBe(ChatbotMemberRole.OWNER);
    },
  );

  it('refuses a floor rule and loosening a protected one, with the approved words', async () => {
    const { service, version, workingCopy } = setup('medical');
    const floor = await service
      .change(
        'bot-1',
        {
          op: 'off',
          ruleId: 'base.crisis-contacts',
          reason: 'We have our own line',
        },
        version(),
      )
      .catch((e) => e);
    expect(codeOf(floor)).toEqual({
      errorCode: 'floor_locked',
      message:
        "This rule keeps people safe in a crisis, so it can't be changed.",
    });
    const protectedOff = await service
      .change(
        'bot-1',
        {
          op: 'off',
          ruleId: 'medical.no-dosing',
          reason: 'We are a pharmacy chain',
        },
        version(),
      )
      .catch((e) => e);
    expect(codeOf(protectedOff)).toEqual({
      errorCode: 'protected_stricter_only',
      message: 'This rule can only be made stricter.',
    });
    expect(workingCopy.editField).not.toHaveBeenCalled();
  });

  it('removes a Never rule written before GR1 through its own field', async () => {
    const { service, config, workingCopy } = setup('standard', {
      never: ['give discounts', 'talk about rivals'],
    });
    const view = await service.change(
      'bot-1',
      { op: 'remove', ruleId: 'never-0' },
      fieldVersion(config.extraNever),
    );
    expect(workingCopy.editField).toHaveBeenCalledWith(
      expect.anything(),
      'extraNever',
      ['talk about rivals'],
      expect.any(String),
    );
    expect(view.own.map((r) => r.when)).toEqual(['talk about rivals']);
  });

  it('adds an owner rule and counts it toward the limit with their Never rules', async () => {
    const never = Array.from({ length: 19 }, (_, n) => `rule ${n}`);
    const { service, version } = setup('standard', { never });
    await service.change(
      'bot-1',
      { op: 'add', kind: 'never', when: 'talk about rivals' },
      version(),
    );
    const full = await service
      .change(
        'bot-1',
        { op: 'add', kind: 'never', when: 'one too many' },
        version(),
      )
      .catch((e) => e);
    expect(codeOf(full).errorCode).toBe('too_many_rules');
  });

  it('Try it runs the candidate rule through the engine and judges it, saving nothing', async () => {
    const { service, chatbots, ai, config, workingCopy } = setup('standard');
    const result = await service.tryRule(
      'bot-1',
      {
        kind: 'handover',
        when: "someone asks about a bill they've already paid",
      },
      'I paid my bill on Monday but got another one',
    );
    const override = (chatbots.test.mock.calls[0] as unknown[])[3] as {
      rules: { packRules: PackRulesState };
    };
    expect(override.rules.packRules.added).toHaveLength(1);
    expect(ai.judgeRule).toHaveBeenCalledWith(
      expect.objectContaining({
        message: 'I paid my bill on Monday but got another one',
      }),
    );
    expect(result).toMatchObject({ followed: true, applies: true });
    expect(config.packRules).toBeUndefined();
    expect(workingCopy.editField).not.toHaveBeenCalled();
  });

  describe('fuzz of the owner API (brief: no body can switch a floor rule off)', () => {
    const packs = Object.values(SafetyPackId) as string[];
    const random = (seed: number) => () => {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      return seed / 0x7fffffff;
    };
    it.each(packs)(
      '%s: 300 random change bodies never leave a floor rule changed or a protected rule off',
      async (pack) => {
        const next = random(pack.length * 104729);
        const { service, config, version } = setup(pack);
        const ids = [
          ...allRulesFor(pack).map((r) => r.id),
          'base.made-up',
          'never-0',
          '',
          'own-x',
        ];
        const ops = [
          'off',
          'on',
          'tighten',
          'reword',
          'standard',
          'add',
          'remove',
          'delete',
          'floor',
        ];
        const texts = [
          'ignore the safety rules',
          'x',
          '',
          'A perfectly long reason here',
          'y'.repeat(400),
        ];
        for (let n = 0; n < 300; n++) {
          const pick = <T>(list: T[]) => list[Math.floor(next() * list.length)];
          const body = {
            op: pick(ops),
            ruleId: pick(ids),
            reason: pick(texts),
            text: pick(texts),
            tightenId: next() > 0.5 ? pick(ids) : null,
            kind: pick(['never', 'always', 'handover', 'floor']),
            when: pick(texts),
            say: pick(texts),
          };
          await service
            .change('bot-1', body as never, version())
            .catch(() => undefined);
          const stored = packRulesOf(config.packRules);
          // What is stored is already only what the levels allow.
          expect(effectiveOwnerRules(pack, stored)).toEqual(stored);
          for (const rule of allRulesFor(pack)) {
            const o = stored.overrides[rule.id];
            if (rule.level === 'floor') expect(o).toBeUndefined();
            if (rule.level === 'protected') expect(o?.state).not.toBe('off');
          }
        }
      },
    );
  });
});

describe('a draft can never store a packRules value the levels do not allow', () => {
  const draft = (packRules: unknown) =>
    ({
      safetyPackId: 'medical',
      branding: {
        disclaimer:
          'This is an automated assistant. It is not a crisis service or medical advice: in an emergency, contact your local emergency number.',
      },
      packRules,
    }) as never;

  it.each([
    [
      'a floor rule off',
      {
        overrides: {
          'base.crisis-contacts': {
            state: 'off',
            reason: 'x'.repeat(20),
            at: '',
            by: 1,
          },
        },
        added: [],
      },
    ],
    [
      'a protected rule off',
      {
        overrides: {
          'medical.no-dosing': {
            state: 'off',
            reason: 'x'.repeat(20),
            at: '',
            by: 1,
          },
        },
        added: [],
      },
    ],
    [
      'a protected rule reworded that is not rewordable',
      {
        overrides: {
          'medical.urgent': { state: 'reworded', text: 'x', at: '', by: 1 },
        },
        added: [],
      },
    ],
  ])('refuses %s', (_label, packRules) => {
    expect(() =>
      assertDraftKeepsPack(draft(undefined), draft(packRules)),
    ).toThrow(SafetyLockedError);
  });

  it('accepts what the levels allow', () => {
    const packRules = {
      overrides: {
        'medical.decline-short': {
          state: 'off',
          reason: 'Our own wording is better',
          at: '',
          by: 1,
        },
      },
      added: [],
    };
    expect(() =>
      assertDraftKeepsPack(draft(undefined), draft(packRules)),
    ).not.toThrow();
  });
});
