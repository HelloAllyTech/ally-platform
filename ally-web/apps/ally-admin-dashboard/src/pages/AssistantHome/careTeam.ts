import type { AssistantHomeView } from "@types";

/** MD1: ally-be's `care_team_internal`, the care-team assistant's safety pack. */
export const CARE_TEAM_PACK = "care_team_internal";

export const isCareTeam = (home: Pick<AssistantHomeView, "safety"> | null | undefined): boolean =>
  home?.safety?.pack?.id === CARE_TEAM_PACK;
