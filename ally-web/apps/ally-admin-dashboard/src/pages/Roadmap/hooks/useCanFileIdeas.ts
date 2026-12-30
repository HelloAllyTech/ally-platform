import { useUser } from "@hooks";

import { canFileIdeas } from "../../Opportunity/access/access";

/**
 * Whether the signed-in person may write ideas: the one rule the bulb, Quick open, the New idea
 * route and ally-be's draft endpoints all share (US-10). A thin wrapper so every door asks the
 * same question with the same inputs.
 */
export const useCanFileIdeas = (): boolean => {
  const { permissions, features, user } = useUser();
  return canFileIdeas(permissions, features, user?.restrictedTenantIds != null);
};
