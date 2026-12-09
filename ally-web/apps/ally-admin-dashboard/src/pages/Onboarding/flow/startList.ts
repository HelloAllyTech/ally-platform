import type { TemplateCard, TemplateCatalogue } from "@types";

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
 * Ally is for mental health nonprofits, nonprofits and social enterprises, so these are not
 * starting points here (they stay in the catalogue, for assistants that already use them).
 */
const FOR_PROFIT = [
  "clinic",
  "salon",
  "restaurant",
  "real_estate",
  "store",
  "coaching",
  "gym",
  "finance_legal",
  "support",
];
/** The internal care-team assistant is set up from a team, not from this screen. */
const NOT_A_START = ["care_teams"];

// SS1 S12: the sessions group's own templates (Loneliness) straight after the other single sessions.
const ORDER: string[] = [
  ...new Set(
    GROUPS.flatMap(g =>
      g.id === "support" ? [...g.templates, ...SESSIONS_GROUP.templates] : [...g.templates],
    ),
  ),
];

/** Every template an account can start from: the curated order first, then the rest as listed. */
export const startTemplates = (catalogue: TemplateCatalogue | undefined): TemplateCard[] => {
  const seen = new Set<string>();
  const all = (catalogue?.groups ?? [])
    .filter(g => !NOT_A_START.includes(g.id))
    .flatMap(g => g.templates)
    .filter(t => {
      if (FOR_PROFIT.includes(t.id) || seen.has(t.id)) return false;
      seen.add(t.id);
      return true;
    });
  const rank = (id: string) => {
    const at = ORDER.indexOf(id);
    return at === -1 ? ORDER.length : at;
  };
  return all
    .map((t, i) => ({ t, i }))
    .sort((a, b) => rank(a.t.id) - rank(b.t.id) || a.i - b.i)
    .map(({ t }) => t);
};

/** A template by id from the whole catalogue, for-profit ones included: older setups used them. */
export const templateById = (
  catalogue: TemplateCatalogue | undefined,
  id: string | null | undefined,
): TemplateCard | null =>
  id ? ((catalogue?.groups ?? []).flatMap(g => g.templates).find(t => t.id === id) ?? null) : null;

export const tileOf = (t: TemplateCard): StartTile => ({
  id: t.id,
  name: t.name,
  line: t.one_liner,
  ...(t.group ? { group: t.group } : {}),
});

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
