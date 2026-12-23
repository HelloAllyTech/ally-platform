import 'reflect-metadata';
import { Reflector } from '@nestjs/core';
import { METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { globSync } from 'glob';
import * as path from 'path';
import {
  FEATURE_TOGGLES,
  FeatureToggleKey,
} from '../../authorization/constants/admin-feature-toggle.constants';
import { PERMISSIONS } from '../../authorization/constants/permissions.constants';
import { FeatureToggleService } from '../../authorization/service/feature-toggle.service';
import { ExecutionManager } from '../../common/execution/execution-manager';
import { CALLER_SCOPED_ROUTE_KEY } from '../decorators/caller-scoped-route.decorator';
import { isAssistantMemberRoute } from '../decorators/assistant-member-route';
import { FEATURE_TOGGLE_KEY } from '../decorators/feature-toggle.decorator';
import { ORG_SCOPED_ROUTE_KEY } from '../decorators/org-scoped-route.decorator';
import { OWN_ORG_ROUTE_KEY } from '../decorators/own-org-route.decorator';

/**
 * FX20 C guard (T20-4): a button the builder app shows is never refused by its route.
 *
 * 1. Every route behind an `orgScopedRoutesOnly` toggle says who reaches it: a team route, an
 *    org-scoped, caller-scoped or own-org route, or it is on the reviewed platform-wide list below.
 *    A new unmarked route fails here, instead of 403-ing an org-restricted builder in the field.
 * 2. `mayActInOwnOrg`, the rule the guard and `canCreate` share, for an org-pinned builder, an Ally
 *    admin and a builder on 2 of 4 bots.
 */

/** Reviewed: staff or platform-wide surfaces an org-restricted builder never reaches. */
const PLATFORM_WIDE: readonly string[] = [
  // Staff support view of a bot's Copilot.
  'AssistantCopilotSupportController.open',
  'AssistantCopilotSupportController.notes',
  // Demos are Ally's own template demo bots. FX21 TA-11: `access` is caller-scoped (every
  // builder's header asks it), so it isn't listed here.
  'DemosController.list',
  'DemosController.enter',
  'DemosController.make',
  // Knowledge-base migration and purge: staff tools across every organisation.
  'KbBookMigrationController.*',
  'KbBookPurgeController.*',
  // The platform number and global WhatsApp settings.
  'WhatsAppAdminController.*',
];

const listed = (route: string) =>
  PLATFORM_WIDE.some((p) =>
    p.endsWith('.*') ? route.startsWith(p.slice(0, -1)) : p === route,
  );

// The builder app's toggle. Other org-scoped toggles (Analytics, Debrief, the knowledge base)
// are platform-wide unless marked, by design.
const orgScopedKeys = new Set(
  FEATURE_TOGGLES.filter(
    (d) => d.orgScopedRoutesOnly && d.key === FeatureToggleKey.WHATSAPP_BOT,
  ).map((d) => d.key as string),
);

function unmarkedRoutes(): string[] {
  const reflector = new Reflector();
  const out: string[] = [];
  const files = globSync(path.join(__dirname, '../../**/*.controller.ts'));
  for (const file of files) {
    const mod = require(file) as Record<string, unknown>;
    for (const C of Object.values(mod)) {
      if (typeof C !== 'function' || !Reflect.getMetadata(PATH_METADATA, C))
        continue;
      const proto = C.prototype as Record<string, unknown>;
      for (const name of Object.getOwnPropertyNames(proto)) {
        const handler = proto[name];
        if (name === 'constructor' || typeof handler !== 'function') continue;
        if (Reflect.getMetadata(METHOD_METADATA, handler) === undefined)
          continue;
        const targets = [handler, C];
        const opt = reflector.getAllAndOverride<{ featureKey?: string }>(
          FEATURE_TOGGLE_KEY,
          targets,
        );
        if (!opt?.featureKey || !orgScopedKeys.has(opt.featureKey)) continue;
        const ctx = {
          getHandler: () => handler,
          getClass: () => C,
        } as never;
        const reachable =
          isAssistantMemberRoute(reflector, ctx) ||
          [
            ORG_SCOPED_ROUTE_KEY,
            CALLER_SCOPED_ROUTE_KEY,
            OWN_ORG_ROUTE_KEY,
          ].some((k) => reflector.getAllAndOverride(k, targets));
        if (!reachable) out.push(`${C.name}.${name}`);
      }
    }
  }
  return out;
}

describe('FX20 C: one permission rule for the button and the route', () => {
  it('every org-scoped-toggle route says who reaches it, or is reviewed platform-wide', () => {
    expect(unmarkedRoutes().filter((r) => !listed(r))).toEqual([]);
  }, 120_000);

  describe('mayActInOwnOrg', () => {
    const make = (o: {
      toggle?: boolean;
      perms?: string[];
      allowlist?: string[] | null;
    }) => {
      const tenantScope = {
        isRestricted: jest.fn(async () => o.allowlist != null),
        ownTenantInScope: jest.fn(async () => {
          if (o.allowlist == null) return true;
          const own = ExecutionManager.getTenantId();
          return Boolean(own) && o.allowlist.includes(own!);
        }),
      };
      const permissions = {
        getUserPermissions: jest.fn(
          async () => o.perms ?? [PERMISSIONS.EDIT_WHATSAPP_BOT],
        ),
      };
      const svc = new FeatureToggleService(
        {} as never,
        {} as never,
        tenantScope as never,
        permissions as never,
      );
      jest.spyOn(svc, 'hasToggle').mockResolvedValue(o.toggle ?? true);
      return svc;
    };
    const asTenant = <T>(tenantId: string, fn: () => Promise<T>) =>
      ExecutionManager.runWithContext(() => {
        ExecutionManager.setAuthContext('7', tenantId);
        return fn();
      });

    it('an org-pinned builder may create in their own organisation', async () => {
      const svc = make({ allowlist: ['org-kisan'] });
      await expect(
        asTenant('org-kisan', () =>
          svc.mayActInOwnOrg(7, FeatureToggleKey.WHATSAPP_BOT, [
            PERMISSIONS.EDIT_WHATSAPP_BOT,
          ]),
        ),
      ).resolves.toBe(true);
    });

    it('…but not when their sign-in carries an organisation off their allowlist', async () => {
      const svc = make({ allowlist: ['org-kisan'] });
      await expect(
        asTenant('org-other', () =>
          svc.mayActInOwnOrg(7, FeatureToggleKey.WHATSAPP_BOT),
        ),
      ).resolves.toBe(false);
    });

    it('an Ally admin (no allowlist) may', async () => {
      const svc = make({ allowlist: null });
      await expect(
        asTenant('ally', () =>
          svc.mayActInOwnOrg(1, FeatureToggleKey.WHATSAPP_BOT),
        ),
      ).resolves.toBe(true);
    });

    it('a builder on 2 of 4 bots (no allowlist, the feature on) may; the team decides the bots', async () => {
      const svc = make({ allowlist: null });
      await expect(
        asTenant('org-a', () =>
          svc.mayActInOwnOrg(9, FeatureToggleKey.WHATSAPP_BOT, [
            PERMISSIONS.EDIT_WHATSAPP_BOT,
          ]),
        ),
      ).resolves.toBe(true);
    });

    it('no edit permission or no feature: no button and no route', async () => {
      await expect(
        asTenant('org-kisan', () =>
          make({ perms: [] }).mayActInOwnOrg(7, FeatureToggleKey.WHATSAPP_BOT, [
            PERMISSIONS.EDIT_WHATSAPP_BOT,
          ]),
        ),
      ).resolves.toBe(false);
      await expect(
        asTenant('org-kisan', () =>
          make({ toggle: false }).mayActInOwnOrg(
            7,
            FeatureToggleKey.WHATSAPP_BOT,
          ),
        ),
      ).resolves.toBe(false);
    });
  });
});
