import { useGetRoadmapMeRoleQuery } from "@api";
import { useGetHubSettingsAccessQuery } from "@api/productHub";

import { hubPath } from "../hubRoutes";
import { type HubToolLink, useToolLinks } from "../HubTools";
import { useManualAccess } from "../manual/access";
import { useShelf } from "../shelf/useShelf";

/** The tools in Settings' Tools menu, in its order (12-25). */
const TOOL_ORDER = ["strategy", "bugs", "manual", "pm-agent", "interviews", "updates", "builder"];

/**
 * The tools this person can open. Each keeps its own gate, the Manual's Roadmap role included, so
 * nobody is offered one that turns them away.
 */
export const useSettingsTools = (): HubToolLink[] => {
  const links = useToolLinks();
  const { data: role } = useGetRoadmapMeRoleQuery();
  const hasRole = !!role && role.role !== "none";
  return TOOL_ORDER.flatMap(key => {
    const link = links.find(t => t.key === key);
    return link && (!link.needsRole || hasRole) ? [link] : [];
  });
};

/** Whether this person looks after Settings (Settings › People), and so sees its tabs. */
export const useLooksAfterSettings = (): {
  mine: boolean;
  known: boolean;
  failed: boolean;
  retry: () => void;
} => {
  const { data, isError, refetch } = useGetHubSettingsAccessQuery();
  return { mine: !!data?.settings, known: !!data, failed: isError && !data, retry: refetch };
};

/**
 * Where Settings opens: People for whoever looks after Settings, else the first tool they can
 * open. Null for someone with neither, who gets no Settings button. `known` is false until then.
 */
export const useSettingsHome = (): { home: string | null; known: boolean } => {
  const { mine, known } = useLooksAfterSettings();
  const tools = useSettingsTools();
  const manual = useManualAccess();
  const { isLoading } = useGetRoadmapMeRoleQuery();
  const { shelf, loading } = useShelf();
  if (mine) return { home: hubPath.settings("people"), known: true };
  return {
    home:
      tools[0]?.to ??
      (manual.manage ? hubPath.settings("manual") : shelf ? hubPath.settings("metrics") : null),
    known: known && !loading && manual.known && !isLoading,
  };
};

/** Whether to draw the Settings button: until that is known it stays, so it never blinks in. */
export const useSeesSettings = (): boolean => {
  const { home, known } = useSettingsHome();
  return !known || home !== null;
};
