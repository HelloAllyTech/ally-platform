import { ASSISTANT_CHANGE } from '../../../assistant-copilot/type/change-event.type';
import {
  TEMPLATES,
  type UseCaseTemplate,
} from '../../../chatbot/templates/templates';
import { SafetyPackId } from '../../enum/bot-draft.enum';
import { TemplateSafetyFixService } from '../template-safety-fix.service';

const clinic = TEMPLATES.find((t) => t.id === 'waitlist')!;
const v1: UseCaseTemplate = {
  ...structuredClone(clinic),
  pack: SafetyPackId.STANDARD,
};
const v2: UseCaseTemplate = {
  ...structuredClone(v1),
  pack: SafetyPackId.MEDICAL,
};

/** Two bots set up from version 1: one as it was, one whose owner changed the pack. */
function build() {
  const bots: Record<
    string,
    { name: string; safetyPack: string; settings: object }
  > = {
    kept: { name: 'Kept', safetyPack: SafetyPackId.STANDARD, settings: {} },
    edited: {
      name: 'Edited',
      safetyPack: SafetyPackId.LEGAL_FINANCIAL,
      settings: {},
    },
  };
  const writes: { sql: string; params: unknown[] }[] = [];
  const updates: { id: string; patch: Record<string, unknown> }[] = [];
  const repoFor = (entity: { name: string }) => ({
    findOne: async ({ where }: { where: Record<string, unknown> }) => {
      if (entity.name === 'AssistantTemplate') {
        if (where.status === 'published') return { version: 2, manifest: v2 };
        if (where.version === 1) return { version: 1, manifest: v1 };
        return null;
      }
      if (entity.name === 'Chatbot') {
        const bot = bots[where.id as string];
        return bot ? { id: where.id, ...bot } : null;
      }
      return null;
    },
    find: async () =>
      entity.name === 'ChatbotTemplateInstall'
        ? ['kept', 'edited'].map((chatbotId) => ({
            chatbotId,
            templateId: 'clinic',
            templateVersion: 1,
            templateKind: 'code',
            setupAnswers: {},
          }))
        : [],
    update: async (where: { id: string }, patch: Record<string, unknown>) => {
      updates.push({ id: where.id, patch });
    },
  });
  const manager = {
    getRepository: repoFor,
    query: async (sql: string, params: unknown[]) => {
      writes.push({ sql, params });
      if (sql.includes('FOR UPDATE')) {
        const bot = bots[params[0] as string];
        return [
          { settings: bot.settings, safetyPack: bot.safetyPack, rules: null },
        ];
      }
      return [];
    },
  };
  const dataSource = {
    getRepository: repoFor,
    query: async () => [{ n: 0 }],
    transaction: async <T>(fn: (m: typeof manager) => Promise<T>) =>
      fn(manager),
  };
  const emitted: { chatbotId: string; summary: string }[] = [];
  const emitter = {
    emit: (name: string, input: { chatbotId: string; summary: string }) => {
      if (name === ASSISTANT_CHANGE) emitted.push(input);
    },
  };
  const service = new TemplateSafetyFixService(
    dataSource as never,
    emitter as never,
  );
  return { service, writes, updates, emitted };
}

describe('TemplateSafetyFixService (Good Bots phase 4: upgrades by recipe)', () => {
  it('previews who gets the fix and who is held, writing nothing', async () => {
    const { service, writes, updates, emitted } = build();
    const view = await service.preview('clinic');
    expect(view).toMatchObject({
      version: 2,
      parts: ['stricter safety rules'],
      counts: { push: 1, held: 1, already: 0 },
    });
    expect(view.bots.find((b) => b.chatbotId === 'edited')).toMatchObject({
      outcome: 'held',
      heldBecause: 'owner_edited',
    });
    expect([writes, updates, emitted]).toEqual([[], [], []]);
  });

  it('pushes to the bot left as it was — live bot and open draft — and tells both owners', async () => {
    const { service, writes, updates, emitted } = build();
    // FX17 A: the push repeats the preview's count and token, and refuses without them.
    await expect(service.push('clinic')).rejects.toMatchObject({
      response: expect.objectContaining({ errorCode: 'confirm_required' }),
    });
    expect(updates).toEqual([]);
    const { confirm } = await service.preview('clinic');
    expect(confirm.count).toBe(1);
    await service.push('clinic', {
      confirm: confirm.count,
      confirmToken: confirm.token,
    });
    // FX17 B: through the one pack writer, the bot's row first.
    expect(
      writes.filter((w) => /UPDATE chatbots\s+SET safety_pack/.test(w.sql)),
    ).toEqual([
      expect.objectContaining({
        params: expect.arrayContaining(['kept', SafetyPackId.MEDICAL]),
      }),
    ]);
    // The open draft gets the same pack, so a later Apply can't put the old one back.
    expect(
      writes.some((w) => /bot_drafts/.test(w.sql) && w.params.includes('kept')),
    ).toBe(true);
    // Nothing is written to the held bot.
    expect(writes.some((w) => w.params?.[0] === 'edited')).toBe(false);
    expect(emitted.map((e) => [e.chatbotId, e.summary])).toEqual([
      ['kept', expect.stringMatching(/^Ally applied a safety fix from /)],
      ['edited', expect.stringMatching(/is waiting for you/)],
    ]);
  });

  it('refuses when nothing is live to push from', async () => {
    const { service } = build();
    const none = Object.create(service) as TemplateSafetyFixService;
    (none as unknown as { dataSource: unknown }).dataSource = {
      getRepository: () => ({ findOne: async () => null }),
    };
    await expect(none.preview('clinic')).rejects.toThrow(/Publish it first/);
  });
});
