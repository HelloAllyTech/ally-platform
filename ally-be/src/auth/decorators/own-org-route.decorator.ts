import { SetMetadata } from '@nestjs/common';

export const OWN_ORG_ROUTE_KEY = 'own-org-route';

/**
 * FX20 C1 (T20-4): marks a route behind an `orgScopedRoutesOnly` feature toggle as one that acts
 * only in the caller's OWN organisation, on rows the caller owns or whose team they are on, as the
 * service checks (a bot draft: stored in the caller's tenant, 404 to anyone but its owner; its
 * working copy: `access.assert` on the draft's bot). An organisation-restricted admin reaches it when
 * their own organisation is on their allowlist: `FeatureToggleService.mayActInOwnOrg`, the same
 * rule the screens read, so a button the app shows is never refused by its route.
 *
 * Mark a route only when its handler writes to the caller's own tenant and reads only rows the
 * caller owns or is on the team of, never an organisation named in the request.
 */
export const OwnOrgRoute = () => SetMetadata(OWN_ORG_ROUTE_KEY, true);
