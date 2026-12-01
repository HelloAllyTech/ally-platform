import { ForbiddenException } from '@nestjs/common';
import { ChatbotMemberRole } from '../../enum/chatbot.enum';
import { CostLockService, sameSetting } from '../cost-lock.service';
import { ChatbotController } from '../../controller/chatbot.controller';
import { AssistantHomeController } from '../../../bot-draft/home/assistant-home.controller';

const lockService = (locked: boolean | 'no-table') =>
  new CostLockService({
    query: jest.fn(async () => {
      if (locked === 'no-table') throw new Error('relation does not exist');
      return [{ costLocked: locked }];
    }),
  } as never);

describe('CostLockService (book plan P6: the cost lock on the form routes)', () => {
  it('refuses an Editor changing a cost setting while an Author has it locked', async () => {
    await expect(
      lockService(true).assertMayChange(
        'bot',
        [ChatbotMemberRole.EDITOR],
        ['model'],
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('lets an Author through, and anyone when unlocked or no lock table yet', async () => {
    await lockService(true).assertMayChange(
      'bot',
      [ChatbotMemberRole.OWNER],
      ['model'],
    );
    await lockService(false).assertMayChange(
      'bot',
      [ChatbotMemberRole.EDITOR],
      ['retrieval'],
    );
    await lockService('no-table').assertMayChange(
      'bot',
      [ChatbotMemberRole.EDITOR],
      ['pageLimits'],
    );
  });

  it('ignores settings the lock does not cover', async () => {
    await lockService(true).assertMayChange(
      'bot',
      [ChatbotMemberRole.EDITOR],
      ['tone', 'greeting'],
    );
  });

  it('compares a resent value regardless of key order', () => {
    expect(
      sameSetting({ provider: 'a', model: 'b' }, { model: 'b', provider: 'a' }),
    ).toBe(true);
    expect(sameSetting(null, undefined)).toBe(true);
    expect(sameSetting({ topK: 4 }, { topK: 8 })).toBe(false);
  });
});

describe('the form routes enforce the cost lock', () => {
  const editor = (settings: Record<string, unknown> = {}) => ({
    assert: jest.fn(async () => ({
      chatbot: {
        id: 'bot',
        model: { provider: 'openai', model: 'gpt-4o-mini' },
        settings,
      },
      roles: [ChatbotMemberRole.EDITOR],
    })),
  });

  it('PATCH chatbots/:id refuses a new model, and lets the same model through', async () => {
    const chatbots = { update: jest.fn(async () => ({ ok: true })) };
    const controller = new ChatbotController(
      chatbots as never,
      editor() as never,
      {} as never,
      {} as never,
      undefined,
      lockService(true),
    );
    await expect(
      controller.update('bot', {
        model: { provider: 'anthropic', model: 'claude-opus-4' },
      } as never),
    ).rejects.toMatchObject({ response: { errorCode: 'cost_locked' } });
    expect(chatbots.update).not.toHaveBeenCalled();
    await controller.update('bot', {
      name: 'Saathi',
      model: { model: 'gpt-4o-mini', provider: 'openai' },
    } as never);
    expect(chatbots.update).toHaveBeenCalledTimes(1);
  });

  it('PUT chatbots/:id/settings refuses a retrieval change, not other settings', async () => {
    const settings = {
      updateChatbotSettings: jest.fn(async () => ({ ok: true })),
    };
    const controller = new ChatbotController(
      {} as never,
      editor({ retrieval: { topK: 4 } }) as never,
      {} as never,
      settings as never,
      undefined,
      lockService(true),
    );
    await expect(
      controller.updateSettings('bot', {
        settings: { retrieval: { topK: 8 } },
      } as never),
    ).rejects.toMatchObject({ response: { errorCode: 'cost_locked' } });
    await controller.updateSettings('bot', {
      settings: { retrieval: { topK: 4 }, declineText: 'Sorry' },
    } as never);
    expect(settings.updateChatbotSettings).toHaveBeenCalledTimes(1);
  });

  it('PATCH chatbots/:id/home refuses page limits, not other fields', async () => {
    const home = { saveField: jest.fn(async () => ({ ok: true })) };
    const controller = new AssistantHomeController(
      home as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never, // checklist (UX2)
      {} as never, // answer rows (UX2)
      {} as never, // templates (UX3)
      editor() as never,
      lockService(true),
    );
    await expect(
      controller.saveField('bot', {
        field: 'pageLimits',
        value: { messagesPerDay: 500 },
        version: 'v',
      } as never),
    ).rejects.toMatchObject({ response: { errorCode: 'cost_locked' } });
    await controller.saveField('bot', {
      field: 'busyText',
      value: 'One moment',
      version: 'v',
    } as never);
    expect(home.saveField).toHaveBeenCalledTimes(1);
  });
});
