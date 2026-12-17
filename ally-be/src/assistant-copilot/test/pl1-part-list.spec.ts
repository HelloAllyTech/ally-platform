import { AssistantCopilotController } from '../controller/assistant-copilot.controller';
import { CopilotModelsController } from '../models/copilot-models.controller';
import { partForScreen, partScreens } from '../models/part-screens';

/** PL1: the part list comes from the same map as the Copilot's open part and the model tools. */
describe('PL1: the part list from the one map', () => {
  const parts = partScreens(
    [
      { key: 'donors', name: 'Donors' },
      { key: 'shifts', name: 'Volunteer shifts' },
    ],
    true,
  );

  it('lists every part in the brief’s order, lists in their own order', () => {
    expect(parts.map((p) => p.ref)).toEqual([
      'knowledge',
      'bot',
      'settings:tone',
      'tables:donors',
      'tables:shifts',
      'procedures:session',
      'memory',
      'safety',
      'settings:translation',
      'channels',
      'people',
    ]);
  });

  it('adds Safety, Channels and People with no model of their own', () => {
    for (const ref of ['safety', 'channels', 'people']) {
      expect(parts.find((p) => p.ref === ref)).toEqual({
        ref,
        screenPart: ref,
        screen: ref,
        label: null,
        hasModel: false,
      });
      // So the model tools and the Copilot's open part treat them as the whole bot.
      expect(partForScreen(ref, parts)).toBeNull();
    }
  });

  it('has no sessions part without a session', () => {
    expect(partScreens([], false).some((p) => p.screenPart === 'flows')).toBe(
      false,
    );
  });

  it('serves the list while the model tools are off', async () => {
    const models = {
      enabled: () => false,
      parts: jest.fn(async () => parts),
    };
    const controller = new CopilotModelsController(
      models as never,
      {} as never,
    );
    await expect(
      controller.parts('11111111-1111-4111-8111-111111111111'),
    ).resolves.toEqual({ enabled: false, parts });
  });

  it('tells the page whether to show the part list: PL1_PARTS_LAYOUT_ENABLED, off by default', async () => {
    const controller = new (AssistantCopilotController as any)(
      { enabled: async () => true },
      { open: async () => ({ sessionId: 's', messages: [] }) },
    ) as AssistantCopilotController;
    const id = '11111111-1111-4111-8111-111111111111';
    const user = { id: 2 } as never;
    const before = process.env.PL1_PARTS_LAYOUT_ENABLED;
    try {
      delete process.env.PL1_PARTS_LAYOUT_ENABLED;
      expect(await controller.open(id, user)).toEqual(
        expect.objectContaining({ enabled: true, partsLayout: false }),
      );
      process.env.PL1_PARTS_LAYOUT_ENABLED = 'true';
      expect((await controller.open(id, user)).partsLayout).toBe(true);
    } finally {
      if (before === undefined) delete process.env.PL1_PARTS_LAYOUT_ENABLED;
      else process.env.PL1_PARTS_LAYOUT_ENABLED = before;
    }
  });
});
