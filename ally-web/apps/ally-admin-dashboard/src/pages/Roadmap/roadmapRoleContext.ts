import { createContext, useContext } from "react";

import type { RoadmapMeRole } from "@types";

/**
 * The caller's Roadmap role, provided by `RoadmapGate` once `GET /v1/roadmap/me/role` answers. Kept
 * apart from the gate (which calls the API) so pages that only need to read the role, like the PM
 * Agent's, do not pull the API layer in.
 */
export const RoadmapRoleContext = createContext<RoadmapMeRole | null>(null);

export const useRoadmapRole = (): RoadmapMeRole => {
  const value = useContext(RoadmapRoleContext);
  return value ?? { role: "none", can: {} };
};

/**
 * The caller's Roadmap role, or null when nothing above provided one (a page rendered outside the
 * gate). For UI that hides what a role cannot use but must not hide everything when the role is
 * simply unknown: the server decides either way.
 */
export const useRoadmapRoleIfKnown = (): RoadmapMeRole | null => useContext(RoadmapRoleContext);
