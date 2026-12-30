import type { RoadmapBuildMode, RoadmapItemDetail } from "@types";

/** The builder's choice, as the status parts carry it; null until they say. */
export const buildModeOf = (
  item: Pick<RoadmapItemDetail, "statusParts">,
): RoadmapBuildMode | null => {
  const parts = (item.statusParts ?? {}) as { buildMode?: unknown };
  return parts.buildMode === "builder_agent" || parts.buildMode === "outside"
    ? parts.buildMode
    : null;
};
