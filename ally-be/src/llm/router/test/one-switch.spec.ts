import { RouteTicketService } from '../route-ticket.service';
import { PrivacyLevel } from '../router.types';

/**
 * RO1 G (M12-8): the router needed ally-be's `MODEL_ROUTER_ENABLED` and ally-ai's
 * `MODEL_ROUTER__ENABLED`, and nothing said so. ally-be's switch now travels on the ticket
 * (`on`), and ally-ai follows it unless its own setting is set (ally-ai's `TestOneSwitch`).
 */
describe('one router switch (RO1 G)', () => {
  const build = (routerEnabled: boolean, ownKey: boolean) =>
    new RouteTicketService({
      enabled: () => true,
      routing: async () => ({
        routerEnabled,
        jobsOn: new Set(['whatsapp-agent-step']),
        sendAllDirect: false,
        unavailable: { expired: new Set(), noStrictProvider: new Set() },
      }),
      ownKeyFor: async () =>
        ownKey ? { accountId: '22222222-2222-4222-8222-222222222222' } : null,
      bot: async () => ({
        chatbotId: '11111111-1111-4111-8111-111111111111',
        accountId: 3,
        privacy: PrivacyLevel.STANDARD,
        modelChoice: { mode: 'standard' },
      }),
    } as any);

  it('carries ally-be’s switch when it is on', async () => {
    expect((await build(true, false).ticket('b'))?.on).toBe(true);
  });

  it('never says on when only an own key routes', async () => {
    const ticket = await build(false, true).ticket('b');
    expect(ticket?.on).toBeUndefined();
    expect(ticket?.keyRef).toBeTruthy();
  });

  it('sends no ticket at all with the switch off and no own key', async () => {
    expect(await build(false, false).ticket('b')).toBeNull();
  });
});
