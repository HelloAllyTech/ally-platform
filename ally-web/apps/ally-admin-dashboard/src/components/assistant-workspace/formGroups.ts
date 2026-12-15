import type {
  AssistantConfigField,
  AssistantConfigSnapshot,
  AssistantLeverGroup,
  AssistantLeverGroupInfo,
} from "@types";

import { WS } from "./copy";

/** The eight groups in the order a builder sees them (ally-be `LEVER_GROUPS`). */
export const LEVER_GROUP_IDS: readonly AssistantLeverGroup[] = [
  "about",
  "knowledge",
  "answers",
  "conversations",
  "actions",
  "safety_privacy",
  "channels",
  "running",
];

/**
 * Names from before the eight groups → the group that holds most of what they held: the registry's
 * six groups and the navigator's seven sections. A field from a server that sends no `leverGroup`,
 * and an older caller or link that names a section, still lands somewhere sensible.
 */
const OLDER_NAMES: Readonly<Record<string, AssistantLeverGroup>> = {
  // The registry's groups.
  personality: "about",
  answering: "answers",
  safety: "safety_privacy",
  settings: "running",
  // The navigator's sections.
  profile: "about",
  skills: "answers",
};

const isLeverGroup = (id: string): id is AssistantLeverGroup =>
  (LEVER_GROUP_IDS as readonly string[]).includes(id);

/** A group by today's name or an older one; null for anything else. */
export const toLeverGroup = (id: string | null | undefined): AssistantLeverGroup | null => {
  if (!id) return null;
  return isLeverGroup(id) ? id : (OLDER_NAMES[id] ?? null);
};

/** The group a field is shown in: the server's, or the nearest one to its older registry group. */
export const leverGroupOf = (field: AssistantConfigField): AssistantLeverGroup =>
  field.leverGroup ?? toLeverGroup(field.group) ?? "running";

/** The groups with their names and questions: the server's, or this copy until they arrive. */
export const groupInfoOf = (
  snapshot: AssistantConfigSnapshot | null | undefined,
): AssistantLeverGroupInfo[] =>
  snapshot?.groups?.length
    ? snapshot.groups
    : LEVER_GROUP_IDS.map(id => ({ id, ...WS.form.groups[id] }));

export interface FormFilter {
  /** Only these groups (today's names or older ones). */
  groups?: readonly string[];
  /** Only these fields. */
  fields?: readonly string[];
  /** Never these fields. */
  omit?: readonly string[];
}

export interface FormGroup {
  info: AssistantLeverGroupInfo;
  fields: AssistantConfigField[];
}

/**
 * The groups the form shows, in order, each with its fields. A group with nothing to show in this
 * good bot is left out, not shown empty: no field of it is offered here, and it holds none of the
 * caller's own content (`extras`: the knowledge slot, the cost lock).
 */
export const formGroups = (
  snapshot: AssistantConfigSnapshot,
  filter: FormFilter = {},
  extras: Partial<Record<AssistantLeverGroup, boolean>> = {},
): FormGroup[] => {
  const only = filter.groups
    ?.map(toLeverGroup)
    .filter((id): id is AssistantLeverGroup => Boolean(id));
  // FIX-14DEC 6 (UI11): a field only Ally changes isn't the owner's to see locked in their form.
  const shown = (f: AssistantConfigField) =>
    !f.allyOnly &&
    (!filter.fields || filter.fields.includes(f.name)) &&
    !(filter.omit ?? []).includes(f.name);
  return groupInfoOf(snapshot)
    .filter(info => !only || only.includes(info.id))
    .map(info => ({
      info,
      fields: snapshot.fields.filter(f => leverGroupOf(f) === info.id && shown(f)),
    }))
    .filter(group => group.fields.length > 0 || Boolean(extras[group.info.id]));
};
