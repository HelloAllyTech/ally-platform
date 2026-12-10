import { Injectable } from '@nestjs/common';
import { FeatureToggleKey } from 'src/authorization/constants/admin-feature-toggle.constants';
import { PERMISSIONS } from 'src/authorization/constants/permissions.constants';
import { FeatureToggleService } from 'src/authorization/service/feature-toggle.service';
import { PermissionsService } from 'src/authorization/service/permissions.service';
import { RoadmapRoleService } from 'src/product-planning/service/roadmap-role.service';
import {
  HUB_AGENT_ANALYTICS_TOOLS,
  HUB_AGENT_MANUAL_TOOLS,
  type HubAgentSourceTool,
} from './front-door.constants';

/**
 * Who may ask the Hub agent about the Product Manual and the admin Analytics aggregates
 * (hub-qa 12-11). The Hub agent acts as its asker, so each source keeps the rule of the screen
 * that already shows it:
 *
 *  - the Manual (`ManualController`): the PRODUCT_MANUAL toggle, VIEW_PRODUCT_ROADMAP and a
 *    Roadmap role;
 *  - usage, language quality and AI spend (`AnalyticsController` overview, language-quality and
 *    token-consumption): the ANALYTICS toggle and SYSTEM_ACCESS. Those charts span every
 *    organization and are not `@OrgScopedRoute`, so an organization-restricted admin, who reaches
 *    only the org-scoped charts, gets neither.
 *
 * A failed read is "no" (the safe side). The tools are the interview researcher's own
 * (`HubResearchSources`): aggregates only, test organisations excluded, no model call.
 */
@Injectable()
export class HubAgentSourceAccess {
  constructor(
    private readonly toggles: FeatureToggleService,
    private readonly permissions: PermissionsService,
    private readonly roles: RoadmapRoleService,
  ) {}

  /** The source tools this person may use, in the order the model reads them. */
  async allowed(userId: number): Promise<HubAgentSourceTool[]> {
    const [manual, analytics] = await Promise.all([
      this.manual(userId).catch(() => false),
      this.analytics(userId).catch(() => false),
    ]);
    return [
      ...(manual ? HUB_AGENT_MANUAL_TOOLS : []),
      ...(analytics ? HUB_AGENT_ANALYTICS_TOOLS : []),
    ];
  }

  async may(userId: number, tool: HubAgentSourceTool): Promise<boolean> {
    return (await this.allowed(userId)).includes(tool);
  }

  private async manual(userId: number): Promise<boolean> {
    const [toggle, perms, role] = await Promise.all([
      this.toggles.hasToggle(userId, FeatureToggleKey.PRODUCT_MANUAL),
      this.permissions.getUserPermissions(userId),
      this.roles.roleOf(userId),
    ]);
    return (
      toggle &&
      perms.includes(PERMISSIONS.VIEW_PRODUCT_ROADMAP) &&
      role !== 'none'
    );
  }

  private async analytics(userId: number): Promise<boolean> {
    const [toggle, perms, orgOnly] = await Promise.all([
      this.toggles.hasToggle(userId, FeatureToggleKey.ANALYTICS),
      this.permissions.getUserPermissions(userId),
      this.toggles.isLimitedToOrgScopedRoutes(
        userId,
        FeatureToggleKey.ANALYTICS,
      ),
    ]);
    return toggle && perms.includes(PERMISSIONS.SYSTEM_ACCESS) && !orgOnly;
  }
}
