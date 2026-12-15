import { FC, useEffect } from "react";

import { useGetRoleplayLabOrgReleasesQuery, type RoleplayLabOrgReleaseItem } from "@api";

/**
 * Loads the released Roleplay Lab roleplays of one organization for its Simulations tab. Rendered
 * only for staff holding the `roleplay_lab` toggle, so nobody else ever calls the Lab's routes.
 */
export const LabReleasesLoader: FC<{
  tenantId: string;
  onChange: (byScenarioId: Map<number, RoleplayLabOrgReleaseItem>) => void;
}> = ({ tenantId, onChange }) => {
  const { data } = useGetRoleplayLabOrgReleasesQuery(tenantId, { skip: !tenantId });
  useEffect(() => {
    onChange(new Map((data?.items ?? []).map(item => [item.scenarioId, item])));
  }, [data, onChange]);
  return null;
};
