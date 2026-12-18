import { ModelRouterConfigService } from '../model-router-config.service';
import { decideRoute } from '../route-decision';
import {
  RouteTicketService,
  ROUTE_TICKET_HEADER,
} from '../route-ticket.service';
import { mayRoute, SAFETY_CATALOGUE } from '../recipe/safety-catalogue';
import { ROUTER_TABLE } from '../router-table.constants';
import { PrivacyLevel, RouteTaken } from '../router.types';
import { parseRecipe } from '../recipe/recipe.types';

/**
 * RO1 C (M12-3): a crisis or safety job never goes through OpenRouter by a switch. Every such
 * job in the router table, at every privacy level, stays direct unless the safety catalogue
 * routes it, which it does nowhere until its crisis suite passed on that route.
 */
const GUARDED = ROUTER_TABLE.filter((j) => j.crisis || j.safety).map(
  (j) => j.id,
);
const LEVELS = [PrivacyLevel.STRICT, PrivacyLevel.STANDARD, PrivacyLevel.OPEN];

describe('crisis and safety jobs are always direct (RO1 C)', () => {
  it('has crisis and safety jobs to guard, and the catalogue routes none of them yet', () => {
    expect(GUARDED.length).toBeGreaterThanOrEqual(6);
    expect(SAFETY_CATALOGUE.every((e) => e.routedAt.length === 0)).toBe(true);
    expect(mayRoute('whatsapp-agent-step', PrivacyLevel.STRICT)).toBe(true);
  });

  it.each(GUARDED)(
    '%s: the decision is direct even when stored as switched on',
    (job) => {
      for (const privacy of LEVELS) {
        const decision = decideRoute({
          jobId: job,
          resolvedModel: 'gpt-5.4-mini',
          resolvedSource: 'prompt',
          privacy,
          modelChoice: { mode: 'standard' },
          routerEnabled: true,
          jobsOn: new Set([job]),
          sendAllDirect: false,
        });
        expect(decision.route).not.toBe(RouteTaken.OPENROUTER);
      }
    },
  );

  it.each(
    GUARDED.filter(
      (id) => ROUTER_TABLE.find((j) => j.id === id)?.path === 'openrouter',
    ),
  )('%s: the Model map switch is refused', async (job) => {
    const service = new ModelRouterConfigService(
      { get: () => undefined } as any,
      {
        findOne: jest.fn(async () => null),
        find: jest.fn(async () => []),
        create: jest.fn((r: any) => r),
        save: jest.fn(),
        update: jest.fn(),
      } as any,
    );
    await expect(service.setJobOn(job, true, 1)).rejects.toMatchObject({
      response: { errorCode: 'crisis_always_direct' },
    });
  });

  it('leaves them off the ticket ally-ai routes by', async () => {
    const service = new RouteTicketService({
      enabled: () => true,
      routing: async () => ({
        routerEnabled: true,
        jobsOn: new Set(['whatsapp-agent-step', ...GUARDED]),
        sendAllDirect: false,
        unavailable: { expired: new Set(), noStrictProvider: new Set() },
      }),
      bot: async () => ({
        chatbotId: '11111111-1111-4111-8111-111111111111',
        accountId: 3,
        privacy: PrivacyLevel.STANDARD,
        modelChoice: { mode: 'standard' },
      }),
    } as any);
    const ticket = JSON.parse(
      (await service.headers('x'))[ROUTE_TICKET_HEADER],
    );
    expect(ticket.jobs).toEqual(['whatsapp-agent-step']);
  });

  it('a guarded safety model with a passed check still routes its job, switch or no switch', async () => {
    const before = process.env.MESH_RECIPE_ENABLED;
    process.env.MESH_RECIPE_ENABLED = 'true';
    const build = (routerEnabled: boolean, passed: string[]) =>
      new RouteTicketService({
        enabled: () => true,
        routing: async () => ({
          routerEnabled,
          jobsOn: new Set(['whatsapp-agent-step']),
          sendAllDirect: false,
          unavailable: { expired: new Set(), noStrictProvider: new Set() },
        }),
        bot: async () => ({
          chatbotId: '11111111-1111-4111-8111-111111111111',
          accountId: 3,
          privacy: PrivacyLevel.STANDARD,
          modelChoice: { mode: 'standard' },
          recipe: parseRecipe({
            safety: {
              'whatsapp-crisis-classify': {
                model: 'openai/gpt-5.4',
                check_id: 'c1',
                set_by: 1,
                set_at: 'x',
              },
            },
          }),
          passedSafetyChecks: new Set(passed),
        }),
      } as any);
    try {
      const passed = await build(true, ['c1']).ticket('b');
      expect(passed?.jobs).toContain('whatsapp-crisis-classify');
      expect(passed?.safety).toEqual({
        'whatsapp-crisis-classify': 'openai/gpt-5.4',
      });
      expect((await build(true, []).ticket('b'))?.jobs).not.toContain(
        'whatsapp-crisis-classify',
      );
      expect(await build(false, ['c1']).ticket('b')).toBeNull();
    } finally {
      if (before === undefined) delete process.env.MESH_RECIPE_ENABLED;
      else process.env.MESH_RECIPE_ENABLED = before;
    }
  });
});
