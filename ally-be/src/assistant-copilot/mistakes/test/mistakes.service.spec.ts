import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import { ChatbotMemberRole } from '../../../chatbot/enum/chatbot.enum';
import { MistakesService } from '../mistakes.service';

const CHATBOT = '00000000-0000-4000-8000-000000000001';

/** A library desk with nothing wrong: two sources, check-ups run after its last change. */
const LIBRARY = {
  purpose: 'Library opening hours and events',
  safetyPack: 'standard',
  languages: ['en'],
  timeZone: 'Asia/Kolkata',
};

interface Setup {
  status?: string;
  held?: number;
  after?: Record<string, unknown>;
  live?: Record<string, unknown>;
  left?: { field: string; reason: string; at: Date }[];
  roles?: ChatbotMemberRole[];
  industry?: string | null;
  waiting?: { id: string; field: string; detail?: Record<string, unknown> }[];
}

function build(setup: Setup = {}) {
  const query = jest.fn(async (sql: string) => {
    if (sql.includes('FROM chatbots')) {
      return [
        {
          status: setup.status ?? 'draft',
          last_tested_at: new Date('2026-12-01'),
          settings: {},
        },
      ];
    }
    if (sql.includes('FROM kb_documents')) {
      return [{ sources: 2, held: setup.held ?? 0 }];
    }
    if (sql.includes('chatbot_checkup_cases')) return [{ n: 3 }];
    if (sql.includes('chatbot_checkup_runs')) {
      return [{ at: new Date('2026-12-05') }];
    }
    if (sql.includes('DISTINCT ON')) return setup.left ?? [];
    if (sql.includes('assistant_change_events')) {
      return [{ at: new Date('2026-12-01') }];
    }
    if (sql.includes('connectors')) return [{ n: 0 }];
    if (sql.includes('FROM bot_drafts')) {
      return [{ industry: setup.industry ?? null }];
    }
    return [];
  });
  const registry = {
    partValues: jest.fn(async (_id: string, options?: { as: string }) =>
      options?.as === 'live'
        ? { ...LIBRARY, ...(setup.live ?? {}) }
        : { ...LIBRARY, ...(setup.after ?? {}) },
    ),
  };
  const changes = {
    record: jest.fn(async (input: unknown) => input),
    waiting: jest.fn(async () => setup.waiting ?? []),
  };
  const access = {
    assertCan: jest.fn(async () => ({
      roles: setup.roles ?? [ChatbotMemberRole.OWNER],
    })),
  };
  const gate = {
    registerMistakeItems: jest.fn(),
    registerApplyCheck: jest.fn(),
  };
  const service = new MistakesService(
    { query } as never,
    registry as never,
    changes as never,
    access as never,
    gate as never,
  );
  return { service, query, registry, changes, access, gate };
}

describe('MistakesService (Good Bots phase 3)', () => {
  it('finds nothing on a bot with nothing wrong', async () => {
    const { service } = build();
    expect(await service.check(CHATBOT)).toEqual({
      mistakes: [],
      blocking: [],
    });
  });

  it('reads documents held for private details as a blocker', async () => {
    const { service } = build({ held: 1 });
    const view = await service.check(CHATBOT);
    expect(view.blocking).toEqual(['personal_details_in_knowledge']);
    expect(view.mistakes[0].left).toBeNull();
  });

  describe('Leave it', () => {
    it('keeps the reason as a History activity row, and the card stays left', async () => {
      const { service, changes } = build({
        after: { purpose: 'Answer anything' },
      });
      await service.leave(
        CHATBOT,
        'purpose_too_broad',
        '  We answer everything on purpose. ',
        7,
      );
      expect(changes.record).toHaveBeenCalledWith(
        expect.objectContaining({
          chatbotId: CHATBOT,
          area: 'activity',
          field: 'mistake:purpose_too_broad',
          reason: 'We answer everything on purpose.',
          userId: 7,
          detail: { mistake: 'purpose_too_broad', left: true },
        }),
      );
    });

    it('shows a left one with its reason, and not as a Heads-up', async () => {
      const { service } = build({
        after: { purpose: 'Answer anything' },
        left: [
          {
            field: 'mistake:purpose_too_broad',
            reason: 'On purpose',
            at: new Date('2026-12-08'),
          },
        ],
      });
      const view = await service.check(CHATBOT);
      expect(view.mistakes[0]).toMatchObject({
        key: 'purpose_too_broad',
        left: { reason: 'On purpose' },
      });
      expect(await service.open(CHATBOT)).toEqual([]);
    });

    it('needs a reason', async () => {
      const { service } = build();
      await expect(
        service.leave(CHATBOT, 'no_knowledge', '   ', 7),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('refuses an unknown key', async () => {
      const { service } = build();
      await expect(
        service.leave(CHATBOT, 'nonsense', 'why', 7),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('refuses a blocker that is a fact', async () => {
      const { service, changes } = build();
      for (const key of [
        'personal_details_in_knowledge',
        'no_person_on_sensitive_bot',
        'wrong_country_helplines',
      ]) {
        await expect(
          service.leave(CHATBOT, key, 'because', 7),
        ).rejects.toBeInstanceOf(BadRequestException);
      }
      expect(changes.record).not.toHaveBeenCalled();
    });

    it('lets an owner keep the rules its subject seemed to call for, and it stops blocking', async () => {
      // FX20 B-C12: the subject is setup's industry (a clinic's library desk on the standard rules).
      const mismatch = { purpose: 'Library: health books and events' };
      expect(
        (
          await build({ after: mismatch, industry: 'gp_clinic' }).service.check(
            CHATBOT,
          )
        ).blocking,
      ).toEqual(['pack_mismatch']);
      const { service, changes } = build({
        after: mismatch,
        industry: 'gp_clinic',
      });
      await service.leave(
        CHATBOT,
        'pack_mismatch',
        'We lend health books; we give no health advice.',
        7,
      );
      expect(changes.record).toHaveBeenCalled();

      const kept = build({
        after: mismatch,
        industry: 'gp_clinic',
        left: [
          {
            field: 'mistake:pack_mismatch',
            reason: 'Books only',
            at: new Date(),
          },
        ],
      });
      expect((await kept.service.check(CHATBOT)).blocking).toEqual([]);
    });

    it('FX20 B-C12: reads the subject from the industry setup classified, the pack’s own source', async () => {
      const { service, query } = build({ industry: 'other' });
      await service.facts(CHATBOT);
      expect(
        query.mock.calls.some(([sql]) =>
          String(sql).includes('FROM bot_drafts'),
        ),
      ).toBe(true);
      expect((await service.facts(CHATBOT)).industry).toBe('other');
    });

    it('lets only an owner keep them', async () => {
      const { service, changes } = build({
        roles: [ChatbotMemberRole.EDITOR],
      });
      await expect(
        service.leave(CHATBOT, 'pack_mismatch', 'Books only', 7),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(changes.record).not.toHaveBeenCalled();
    });
  });

  describe('Apply', () => {
    const NO_PERSON = {
      purpose: 'Peer support for students',
      safetyPack: 'mental_health',
    };

    it('checks nothing on a draft, which has no Apply', async () => {
      const { service } = build({ after: NO_PERSON });
      expect(await service.addedByApply(CHATBOT)).toEqual([]);
    });

    it('refuses an Apply that brings in a blocker', async () => {
      const { service } = build({
        status: 'live',
        live: { ...NO_PERSON, humanContact: { phone: '+91 98000 11223' } },
        after: { ...NO_PERSON, humanContact: {} },
      });
      const refusal = service.assertApplyAddsNone(CHATBOT);
      await expect(refusal).rejects.toBeInstanceOf(ConflictException);
      await expect(refusal).rejects.toMatchObject({
        response: {
          errorCode: 'apply_adds_mistake',
          message:
            'Not applied: no way to reach a person. Fix it first, then apply.',
        },
      });
    });

    it('lets an Apply through when the blocker was already live', async () => {
      const { service } = build({
        status: 'live',
        live: NO_PERSON,
        after: NO_PERSON,
      });
      await expect(service.assertApplyAddsNone(CHATBOT)).resolves.toBe(
        undefined,
      );
    });

    it('refuses applying only some changes when they can bring the blocker in', async () => {
      const setup = {
        status: 'live',
        live: { ...NO_PERSON, humanContact: { phone: '+91 98000 11223' } },
        after: { ...NO_PERSON, humanContact: {} },
      };
      const { service } = build(setup);
      await expect(
        service.assertApplyAddsNone(CHATBOT, ['introduction']),
      ).resolves.toBe(undefined);
      await expect(
        service.assertApplyAddsNone(CHATBOT, ['humanContact']),
      ).rejects.toBeInstanceOf(ConflictException);
    });

    it('applies a lever’s parts together when reading which fields go', async () => {
      const { service } = build({
        waiting: [
          { id: 'a', field: 'humanContact', detail: { group: 'g1' } },
          { id: 'b', field: 'handover', detail: { group: 'g1' } },
          { id: 'c', field: 'introduction' },
        ],
      });
      expect(await service.fieldsOfWaiting(CHATBOT, ['b'])).toEqual([
        'humanContact',
        'handover',
      ]);
      expect(await service.fieldsOfWaiting(CHATBOT)).toBeUndefined();
    });
  });

  it('returns a Heads-up for each mistake a change brought in', async () => {
    const values: Record<string, unknown> = { ...LIBRARY };
    const { service, registry } = build();
    registry.partValues.mockImplementation(async () => ({
      ...LIBRARY,
      ...values,
    }));
    const { result, headsUps } = await service.aroundChange(
      CHATBOT,
      async () => {
        values.purpose = 'Answer anything';
        return 'done';
      },
    );
    expect(result).toBe('done');
    expect(headsUps).toEqual([
      expect.objectContaining({
        key: 'purpose_too_broad',
        source: 'after_change',
      }),
    ]);
  });

  it('never stops a change when the check fails', async () => {
    const { service, registry } = build();
    registry.partValues.mockRejectedValue(new Error('down'));
    await expect(
      service.aroundChange(CHATBOT, async () => 'done'),
    ).resolves.toEqual({ result: 'done', headsUps: [] });
  });

  it('registers its blockers and the Apply check with the go-live gate', async () => {
    const { service, gate } = build({ held: 1 });
    service.onModuleInit();
    const [items] = gate.registerMistakeItems.mock.calls[0] as [
      (id: string) => Promise<{ item: string }[]>,
    ];
    expect((await items(CHATBOT)).map((i) => i.item)).toEqual([
      'private_details',
    ]);
    expect(gate.registerApplyCheck).toHaveBeenCalled();
  });
});
