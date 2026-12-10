import { groupIcon, hasOwnIcon } from "./CardIcon";
import { GROUPS, SESSIONS_GROUP } from "./groups";

/** One tile on screen 1. */
export interface StartTile {
  id: string;
  name: string;
  line: string;
  /** The catalogue's group, when the tile came from it (SS1 S12: `sessions`). */
  group?: string;
}

/**
 * The group saved with a choice: the curated one it sits in, or "more". A template the catalogue
 * puts in Self-help sessions (only while guided sessions are on) is saved as "sessions".
 */
export const groupOf = (templateId: string, catalogueGroup?: string): string =>
  catalogueGroup === SESSIONS_GROUP.id
    ? SESSIONS_GROUP.id
    : (GROUPS.find(g => (g.templates as readonly string[]).includes(templateId))?.id ?? "more");

/**
 * The icon a tile wears: its own, else its group's, else the plain template one. A template the
 * catalogue puts in Self-help sessions (SS1 S12) that has no icon of its own wears the sessions one.
 */
export const iconOf = (templateId: string, catalogueGroup?: string): string => {
  if (hasOwnIcon(templateId)) return templateId;
  const group = groupOf(templateId, catalogueGroup);
  return group === "more" ? "template" : groupIcon(group);
};

/** Search: every word typed is somewhere in the name or the line. */
export const matches = (tile: StartTile, query: string): boolean => {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const text = `${tile.name} ${tile.line}`.toLowerCase();
  return words.every(w => text.includes(w));
};
