import { ForbiddenException } from '@nestjs/common';
import {
  TEMPLATES,
  type UseCaseTemplate,
} from 'src/chatbot/templates/templates';
import { ChangeActor, ChangeOrigin } from '../../enum/assistant-copilot.enum';
import type { ConfigRegistryService } from '../../service/config-registry.service';
import { TemplateLeverService } from '../template-lever.service';

/** A registry over a plain map of field values, recording each write. */
function fakeRegistry(values: Record<string, unknown>) {
  const writes: { field: string; value: unknown; options: unknown }[] = [];
  const refuse = new Set<string>();
  const registry = {
    read: jest.fn(async (_id: string, field: string) => ({
      field: {},
      value: values[field] ?? null,
      version: 'v',
    })),
    write: jest.fn(
      async (_id: string, field: string, value: unknown, options: unknown) => {
        if (refuse.has(field)) {
          throw new ForbiddenException({
            errorCode: 'author_only_loosen',
            message: 'Only an Author can make this less strict.',
          });
        }
        writes.push({ field, value, options });
        values[field] = value;
        return { event: { id: `e-${field}` } };
      },
    ),
  };
  return {
    registry: registry as unknown as ConfigRegistryService,
    writes,
    refuse,
  };
}

const template = (): UseCaseTemplate => ({
  ...structuredClone(TEMPLATES.find((t) => t.id === 'helpline')!),
  levers: {
    greeting: 'Hello from {name}.',
    how_it_sounds: 'warm',
    who_can_chat: { whatsapp: 'anyone', chatPage: 'public' },
    // Good Bots phase 5: live, so written like the rest (the floor mark is the template's own).
    age_check: { on: true, minimumAge: 18, floor: true },
    // Still planned: kept for later.
    reminders: [],
  },
});

describe('TemplateLeverService', () => {
  it('in setup writes every live preset as the person, with {name} filled, and keeps planned ones', async () => {
    const { registry, writes } = fakeRegistry({ tone: 'professional' });
    const service = new TemplateLeverService(registry);
    const outcome = await service.apply({
      chatbotId: 'b1',
      template: template(),
      userId: 7,
      setup: true,
      name: 'Sahara Trust',
    });
    expect(writes.map((w) => [w.field, w.value])).toEqual([
      ['introduction', 'Hello from Sahara Trust.'],
      ['tone', 'warm'],
      ['ageCheck', { on: true, minimumAge: 18 }],
      ['accessMode', { whatsapp: 'anyone', chatPage: 'public' }],
    ]);
    expect(writes[0].options).toEqual(
      expect.objectContaining({
        actor: ChangeActor.PERSON,
        origin: ChangeOrigin.FORM,
        userId: 7,
        summary: `Greeting: set by the ${template().name} template`,
      }),
    );
    // The age check and who can chat ask first: in setup the person's choice of the template is
    // that click.
    expect(writes[2].options).toEqual(
      expect.objectContaining({ confirmedBy: 'form' }),
    );
    expect(writes[3].options).toEqual(
      expect.objectContaining({ confirmedBy: 'form' }),
    );
    expect(writes[0].options).not.toHaveProperty('confirmedBy');
    expect(outcome.applied.map((a) => a.key)).toEqual([
      'greeting',
      'how_it_sounds',
      'age_check',
      'who_can_chat',
    ]);
    expect(outcome.later.map((l) => l.key)).toEqual(['reminders']);
  });

  it('on a bot that exists, keeps feedback its author turned off and fills it where never set', async () => {
    const withFeedback = (): UseCaseTemplate => ({
      ...template(),
      levers: {
        feedback_from_people: { afterAnAnswer: true, afterASession: false },
      },
    });
    const off = fakeRegistry({
      feedback: { afterAnAnswer: false, afterASession: false },
    });
    const kept = await new TemplateLeverService(off.registry).apply({
      chatbotId: 'b1',
      template: withFeedback(),
      userId: 7,
      setup: false,
      name: 'Sahara Trust',
    });
    expect(off.writes).toEqual([]);
    expect(kept.kept.map((k) => k.key)).toEqual(['feedback_from_people']);

    const unset = fakeRegistry({});
    const filled = await new TemplateLeverService(unset.registry).apply({
      chatbotId: 'b1',
      template: withFeedback(),
      userId: 7,
      setup: false,
      name: 'Sahara Trust',
    });
    expect(unset.writes.map((w) => [w.field, w.value])).toEqual([
      ['feedback', { afterAnAnswer: true, afterASession: false }],
    ]);
    expect(filled.applied.map((k) => k.key)).toEqual(['feedback_from_people']);
  });

  it('on a bot that exists, keeps what its builder set and offers levers that ask first', async () => {
    const { registry, writes } = fakeRegistry({
      introduction: 'Our own hello.',
      tone: 'warm',
      accessMode: { whatsapp: 'listed', chatPage: 'invite' },
    });
    const service = new TemplateLeverService(registry);
    const outcome = await service.apply({
      chatbotId: 'b1',
      template: template(),
      userId: 7,
      setup: false,
      name: 'Sahara Trust',
    });
    expect(writes).toEqual([]);
    expect(outcome.kept.map((k) => k.key)).toEqual(['greeting']);
    expect(outcome.same.map((k) => k.key)).toEqual(['how_it_sounds']);
    expect(outcome.toConfirm).toEqual([
      {
        key: 'age_check',
        label: 'Age check',
        field: 'ageCheck',
        value: { on: true, minimumAge: 18 },
      },
      {
        key: 'who_can_chat',
        label: 'Who can chat',
        field: 'accessMode',
        value: { whatsapp: 'anyone', chatPage: 'public' },
      },
    ]);
  });

  it('on a bot that exists, fills what is still empty', async () => {
    const { registry, writes } = fakeRegistry({ introduction: '' });
    const service = new TemplateLeverService(registry);
    await service.apply({
      chatbotId: 'b1',
      template: { ...template(), levers: { greeting: 'Hi from {name}.' } },
      userId: 7,
      setup: false,
      name: 'Asha',
    });
    expect(writes.map((w) => [w.field, w.value])).toEqual([
      ['introduction', 'Hi from Asha.'],
    ]);
  });

  it('reports a refusal in the registry’s words and carries on', async () => {
    const { registry, writes, refuse } = fakeRegistry({});
    refuse.add('accessMode');
    const service = new TemplateLeverService(registry);
    const outcome = await service.apply({
      chatbotId: 'b1',
      template: template(),
      userId: 7,
      setup: true,
      name: 'X',
    });
    expect(outcome.refused).toEqual([
      {
        key: 'who_can_chat',
        label: 'Who can chat',
        message: 'Only an Author can make this less strict.',
      },
    ]);
    expect(writes.map((w) => w.field)).toEqual([
      'introduction',
      'tone',
      'ageCheck',
    ]);
  });

  it('reads a bot’s live template levers by their registry fields', async () => {
    const { registry } = fakeRegistry({
      introduction: 'Hello.',
      tone: 'formal',
    });
    const levers = await new TemplateLeverService(registry).read('b1');
    expect(levers.greeting).toBe('Hello.');
    expect(levers.how_it_sounds).toBe('formal');
    // Planned levers have no field yet, so nothing is read for them.
    expect(levers).not.toHaveProperty('reminders');
  });

  it('registers itself with the template services on start', () => {
    const { registry } = fakeRegistry({});
    const templates = { registerLeverPresets: jest.fn() };
    const admin = { registerLeverReader: jest.fn() };
    new TemplateLeverService(
      registry,
      templates as never,
      admin as never,
    ).onModuleInit();
    expect(templates.registerLeverPresets).toHaveBeenCalledTimes(1);
    expect(admin.registerLeverReader).toHaveBeenCalledTimes(1);
  });
});
