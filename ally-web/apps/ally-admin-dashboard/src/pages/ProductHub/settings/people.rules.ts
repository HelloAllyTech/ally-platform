import type { HubJob, HubJobHolder, HubRole, HubRolePerson, HubRolesView } from "@api/productHub";

import { peopleCopy as c } from "../copy";
import { pickerLabeller } from "../pickerLabels";

export const holderKey = (h: HubJobHolder): string =>
  h.kind === "role" ? `role:${h.roleId}` : h.kind === "person" ? `person:${h.userId}` : h.auto;

/** The opposite of `holderKey`, for a select's value. */
export const holderFromKey = (key: string): HubJobHolder => {
  const [kind, id] = key.split(":");
  if (kind === "role") return { kind, roleId: id };
  if (kind === "person") return { kind, userId: Number(id) };
  return { kind: "auto", auto: key as Extract<HubJobHolder, { kind: "auto" }>["auto"] };
};

export const jobName = (job: HubJob): string => job.piece ?? c.jobs[job.key]?.name ?? job.key;

/** Whether this job's order is used: who is asked next, or who is first. */
export const isOrdered = (job: HubJob): boolean =>
  job.group === "answers" || job.key === "own_agent_ideas";

/** Whether anyone does a job. The leader alone isn't enough: an opportunity may have none yet. */
export const someoneDoes = (holders: HubJobHolder[], roles: HubRole[]): boolean =>
  holders.some(h =>
    h.kind === "role"
      ? !!roles.find(r => r.id === h.roleId)?.userIds.length
      : h.kind === "person" || h.auto !== "opportunity_leader",
  );

export const jobsOf = (view: HubRolesView, roleId: string): HubJob[] =>
  view.jobs.filter(j => j.holders.some(h => h.kind === "role" && h.roleId === roleId));

/** The jobs nobody would do without this role. */
export const leftAlone = (view: HubRolesView, roleId: string): HubJob[] =>
  jobsOf(view, roleId).filter(
    j =>
      someoneDoes(j.holders, view.roles) &&
      !someoneDoes(
        j.holders.filter(h => !(h.kind === "role" && h.roleId === roleId)),
        view.roles,
      ),
  );

const firstName = (name: string) => name.split(" ")[0];

/** How the page names people and holders. */
export const labels = (view: HubRolesView) => {
  const full = pickerLabeller(view.people);
  const person = (userId: number): HubRolePerson =>
    view.people.find(x => x.userId === userId) ?? {
      userId,
      name: null,
      hubOn: false,
      canPick: false,
    };
  const role = (id: string) => view.roles.find(r => r.id === id);
  return {
    person,
    name: (userId: number) => full(person(userId)),
    first: (userId: number) => firstName(full(person(userId))),
    role,
    holder: (h: HubJobHolder): string =>
      h.kind === "role"
        ? (role(h.roleId)?.name ?? "")
        : h.kind === "person"
          ? full(person(h.userId))
          : c.autos[h.auto],
  };
};
export type PeopleLabels = ReturnType<typeof labels>;

/** "A and B", "A, B and C". */
export const andList = (names: string[]): string =>
  names.length < 2
    ? (names[0] ?? "")
    : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;

/** Who accepts or rejects opportunities, in words: "Product owner", "Product owner or Asha Rao". */
export const whoDecides = (view: HubRolesView | undefined): string => {
  const job = view?.jobs.find(j => j.key === "decide_opportunity");
  if (!view || !job?.holders.length) return c.productOwner;
  const l = labels(view);
  const names = job.holders.map(l.holder);
  return names.length < 2
    ? names[0]
    : `${names.slice(0, -1).join(", ")} or ${names[names.length - 1]}`;
};
