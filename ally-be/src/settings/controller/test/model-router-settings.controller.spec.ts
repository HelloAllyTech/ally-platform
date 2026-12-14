import { ModelRouterSettingsController } from '../model-router-settings.controller';

describe('MESH1 emergency switch endpoint', () => {
  const build = (enabled = true) => {
    const settings = {
      enabled: () => enabled,
      jobsOn: () =>
        new Set(enabled ? ['whatsapp-agent-step', 'chatbot-memory-check'] : []),
      global: jest.fn(async () => ({ sendAllDirect: false })),
      setSendAllDirect: jest.fn(async (on: boolean, userId: number) => ({
        sendAllDirect: on,
        updatedBy: userId,
        updatedAt: '2026-12-14T10:00:00.000Z',
      })),
    };
    return {
      controller: new ModelRouterSettingsController(settings as any),
      settings,
    };
  };

  it('reads the router state, the jobs on and the switch', async () => {
    const { controller } = build();
    expect(await controller.get()).toEqual({
      routerEnabled: true,
      jobsOn: ['chatbot-memory-check', 'whatsapp-agent-step'],
      sendAllDirect: false,
      updatedBy: null,
      updatedAt: null,
    });
  });

  it('turns the switch on, saying who did it', async () => {
    const { controller, settings } = build();
    const result = await controller.update({ sendAllDirect: true }, {
      id: 42,
    } as any);
    expect(settings.setSendAllDirect).toHaveBeenCalledWith(true, 42);
    expect(result).toMatchObject({ sendAllDirect: true, updatedBy: 42 });
  });

  it('says when the router is off', async () => {
    const { controller } = build(false);
    expect(await controller.get()).toMatchObject({
      routerEnabled: false,
      jobsOn: [],
    });
  });
});
