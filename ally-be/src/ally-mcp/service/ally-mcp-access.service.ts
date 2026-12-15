import { Injectable } from '@nestjs/common';
import { FeatureToggleService } from 'src/authorization/service/feature-toggle.service';
import { PermissionsService } from 'src/authorization/service/permissions.service';
import {
  ALLY_MCP_TOOLSET_GATES,
  AllyMcpToolset,
} from '../constants/ally-mcp.constants';

/**
 * Which tool sets a person may put on an Ally MCP key, and use through one, right now: each tool
 * set's own toggle, if it has one, and permissions (`ALLY_MCP_TOOLSET_GATES`). Both lookups are cached by their
 * services, so checking on every request is cheap. A failed lookup counts as no access.
 */
@Injectable()
export class AllyMcpAccessService {
  constructor(
    private readonly toggles: FeatureToggleService,
    private readonly permissions: PermissionsService,
  ) {}

  async availableToolsets(userId: number): Promise<Set<AllyMcpToolset>> {
    const [enabled, granted] = await Promise.all([
      this.toggles.getEnabledKeys(userId).catch(() => [] as string[]),
      this.permissions.getUserPermissions(userId).catch(() => [] as string[]),
    ]);
    return new Set(
      ALLY_MCP_TOOLSET_GATES.filter(
        (gate) =>
          (gate.toggle === null || enabled.includes(gate.toggle)) &&
          gate.permissions.every((p) => granted.includes(p)),
      ).map((gate) => gate.id),
    );
  }
}
