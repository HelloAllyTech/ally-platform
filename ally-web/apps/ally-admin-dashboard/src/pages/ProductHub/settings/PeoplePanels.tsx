import React, { useState } from "react";

import { Button as DsButton, Checkbox, Dialog, Field, Input } from "@ally-ui-mono/design-system";
import {
  type HubJob,
  type HubJobHolder,
  type HubRole,
  type HubRolesView,
  useCreateHubRoleMutation,
  useDeleteHubRoleMutation,
  useSetHubJobMutation,
  useUpdateHubRoleMutation,
} from "@api/productHub";

import { peopleCopy as c } from "../copy";
import { runHubSaveOk } from "./feedback";
import {
  andList,
  holderFromKey,
  holderKey,
  isOrdered,
  jobName,
  jobsOf,
  leftAlone,
  type PeopleLabels,
  someoneDoes,
} from "./people.rules";
import { AddPicker, PickedList, Takeovers, takeoverList } from "./PeopleParts";
import { SidePanel } from "./SidePanel";

interface Shared {
  view: HubRolesView;
  l: PeopleLabels;
  onClose: () => void;
}

const moved = <T,>(list: T[], from: number, to: number): T[] => {
  const out = [...list];
  const [x] = out.splice(from, 1);
  out.splice(to, 0, x);
  return out;
};
const without = <T,>(list: T[], i: number): T[] => list.filter((_, at) => at !== i);

const Footer: React.FC<{
  save?: string;
  saving: boolean;
  disabled: boolean;
  onSave: () => void;
  onCancel: () => void;
}> = ({ save = c.save, saving, disabled, onSave, onCancel }) => (
  <>
    <DsButton variant="primary" size="md" disabled={disabled || saving} onClick={onSave}>
      {saving ? c.saving : save}
    </DsButton>
    <DsButton variant="secondary" size="md" disabled={saving} onClick={onCancel}>
      {c.cancel}
    </DsButton>
  </>
);

/** Who does one job: roles, people, and the ones the Hub fills in. */
export const JobPanel: React.FC<Shared & { job: HubJob }> = ({ view, l, job, onClose }) => {
  const [holders, setHolders] = useState(job.holders);
  const [save, { isLoading }] = useSetHubJobMutation();
  const keys = holders.map(holderKey);
  const dirty = keys.join() !== job.holders.map(holderKey).join();
  const ordered = isOrdered(job);
  const names = (ids: number[]) => ids.map(l.first).join(", ");
  const free = (h: HubJobHolder) => !keys.includes(holderKey(h));
  const label =
    job.group === "answers"
      ? c.job.ordered
      : ordered
        ? c.job.first
        : job.group === "told"
          ? c.job.everyone
          : c.job.anyOf;
  const problem = someoneDoes(holders, view.roles)
    ? null
    : holders.some(h => h.kind === "auto")
      ? c.job.leaderOnly
      : c.job.empty;

  return (
    <SidePanel
      wide
      title={jobName(job)}
      held={dirty}
      onClose={onClose}
      footer={
        <Footer
          saving={isLoading}
          disabled={!dirty || !!problem}
          onCancel={onClose}
          onSave={() =>
            void runHubSaveOk(() => save({ key: job.key, holders }), c.saved).then(
              ok => ok && onClose(),
            )
          }
        />
      }
    >
      <p className="m-0 text-base text-typography-700">
        {job.piece ? c.answersAbout(job.piece) : c.jobs[job.key]?.about}
      </p>
      <div className="flex flex-col gap-1">
        <h3 className="m-0 text-sm font-semibold">{label}</h3>
        <PickedList
          label={label}
          ordered={ordered}
          items={holders.map(h => ({
            key: holderKey(h),
            name: l.holder(h),
            note:
              h.kind === "role" ? names(l.role(h.roleId)?.userIds ?? []) || c.nobody : undefined,
            hubOff: h.kind === "person" && !l.person(h.userId).hubOn,
            fixed: h.kind === "auto" && job.locked.includes(h.auto),
          }))}
          onMove={(from, to) => setHolders(hs => moved(hs, from, to))}
          onRemove={i => setHolders(hs => without(hs, i))}
        />
        {problem && (
          <p role="alert" className="m-0 pt-2 text-sm text-destructive-600">
            {problem}
          </p>
        )}
      </div>
      <AddPicker
        id="hub-job-add"
        label={c.job.add}
        groups={[
          {
            title: c.job.groups.roles,
            options: view.roles
              .filter(r => free({ kind: "role", roleId: r.id }))
              .map(r => ({
                key: `role:${r.id}`,
                name: r.name,
                note: c.job.count(r.userIds.length),
              })),
          },
          {
            title: c.job.groups.auto,
            options: job.autos
              .filter(auto => free({ kind: "auto", auto }))
              .map(auto => ({ key: auto, name: c.autos[auto] })),
          },
          {
            title: c.job.groups.people,
            options: view.people
              .filter(p => p.canPick && free({ kind: "person", userId: p.userId }))
              .map(p => ({
                key: `person:${p.userId}`,
                name: l.name(p.userId),
                hubOff: !p.hubOn,
              })),
          },
        ]}
        onPick={key => setHolders(hs => [...hs, holderFromKey(key)])}
      />
    </SidePanel>
  );
};

/** How many jobs a new role offers before "Show all": the ones that answer for a piece. */
const FIRST_GROUP = "answers";

/** A role's name and people; a new one can take jobs in the same step. */
export const RolePanel: React.FC<
  Shared & { role: HubRole | null; onRemove: (role: HubRole) => void }
> = ({ view, l, role, onRemove, onClose }) => {
  const [name, setName] = useState(role?.name ?? "");
  const [userIds, setUserIds] = useState(role?.userIds ?? []);
  const [jobs, setJobs] = useState<string[]>([]);
  const [all, setAll] = useState(false);
  const [takeovers, setTakeovers] = useState<Record<string, string>>({});
  const [create, creating] = useCreateHubRoleMutation();
  const [update, updating] = useUpdateHubRoleMutation();
  const dirty =
    name.trim() !== (role?.name ?? "") ||
    userIds.join() !== (role?.userIds ?? []).join() ||
    jobs.length > 0;
  // Emptied: the jobs only this role did need someone first.
  const alone = role && !userIds.length ? leftAlone(view, role.id) : [];
  const off = userIds.filter(id => !l.person(id).hubOn).map(l.first);
  const used = role ? jobsOf(view, role.id) : [];

  const submit = async () => {
    const ok = role
      ? await runHubSaveOk(
          () => update({ id: role.id, name, userIds, takeovers: takeoverList(alone, takeovers) }),
          c.saved,
        )
      : await runHubSaveOk(() => create({ name, userIds, jobs }), c.saved);
    if (ok) onClose();
  };

  return (
    <SidePanel
      wide
      title={role?.name ?? c.role.newTitle}
      held={dirty}
      onClose={onClose}
      footer={
        <Footer
          save={role ? c.save : c.role.create}
          saving={creating.isLoading || updating.isLoading}
          disabled={!dirty || !name.trim() || alone.some(j => !takeovers[j.key])}
          onSave={() => void submit()}
          onCancel={onClose}
        />
      }
    >
      <Field id="hub-role-name" label={c.role.name}>
        <Input
          placeholder={role ? undefined : c.role.namePlaceholder}
          maxLength={60}
          value={name}
          onChange={e => setName(e.target.value)}
        />
      </Field>
      <div className="flex flex-col gap-1">
        <h3 className="m-0 text-sm font-semibold">{c.role.people}</h3>
        <p className="m-0 text-sm text-typography-700">{c.role.peopleAbout}</p>
        <PickedList
          label={c.role.people}
          ordered
          items={userIds.map(id => ({
            key: String(id),
            name: l.name(id),
            hubOff: !l.person(id).hubOn,
          }))}
          onMove={(from, to) => setUserIds(ids => moved(ids, from, to))}
          onRemove={i => setUserIds(ids => without(ids, i))}
        />
      </div>
      <AddPicker
        id="hub-role-add"
        label={c.role.addPerson}
        groups={[
          {
            options: view.people
              .filter(p => p.canPick && !userIds.includes(p.userId))
              .map(p => ({ key: String(p.userId), name: l.name(p.userId), hubOff: !p.hubOn })),
          },
        ]}
        onPick={key => setUserIds(ids => [...ids, Number(key)])}
      />
      {off.length > 0 && (
        <p role="note" className="m-0 bg-warning-50 px-4 py-3 text-sm text-typography-900">
          {c.role.hubOff(andList(off))}
        </p>
      )}
      {role && alone.length > 0 && (
        <div className="flex flex-col gap-3">
          <p role="alert" className="m-0 text-sm text-destructive-600">
            {c.role.takesOver}
          </p>
          <Takeovers
            view={view}
            l={l}
            roleId={role.id}
            jobs={alone}
            value={takeovers}
            onChange={setTakeovers}
          />
        </div>
      )}
      {role ? (
        <>
          <div className="flex flex-col gap-1.5">
            <h3 className="m-0 text-sm font-semibold">{c.role.usedFor}</h3>
            {used.length ? (
              <ul className="m-0 flex list-none flex-col gap-1.5 p-0 text-base">
                {used.map(j => (
                  <li key={j.key}>{c.usedFor(j.group, jobName(j))}</li>
                ))}
              </ul>
            ) : (
              <p className="m-0 text-base text-typography-700">{c.role.usedForNone}</p>
            )}
          </div>
          <div>
            <DsButton variant="ghost" size="sm" onClick={() => onRemove(role)}>
              {c.role.remove}
            </DsButton>
          </div>
        </>
      ) : (
        <div className="flex flex-col gap-2">
          <h3 className="m-0 text-sm font-semibold">{c.role.useFor}</h3>
          <p className="m-0 text-sm text-typography-700">{c.role.useForAbout}</p>
          {(["answers", "decides", "told", "settings"] as const)
            .filter(g => all || g === FIRST_GROUP)
            .map(g => (
              <fieldset key={g} className="m-0 flex flex-col gap-2 border-0 p-0">
                <legend className="p-0 pb-1 text-xs text-typography-700">
                  {c.work.groups[g].title}
                </legend>
                {view.jobs
                  .filter(j => j.group === g)
                  .map(j => (
                    <Checkbox
                      key={j.key}
                      label={jobName(j)}
                      checked={jobs.includes(j.key)}
                      onCheckedChange={checked =>
                        setJobs(ks => (checked ? [...ks, j.key] : ks.filter(k => k !== j.key)))
                      }
                    />
                  ))}
              </fieldset>
            ))}
          {!all && (
            <div>
              <DsButton variant="ghost" size="sm" onClick={() => setAll(true)}>
                {c.role.showAll(view.jobs.length)}
              </DsButton>
            </div>
          )}
        </div>
      )}
    </SidePanel>
  );
};

/** Deleting a role: who takes over the jobs only it did, first. */
export const DeleteRole: React.FC<Shared & { role: HubRole }> = ({ view, l, role, onClose }) => {
  const alone = leftAlone(view, role.id);
  const [takeovers, setTakeovers] = useState<Record<string, string>>({});
  const [remove, { isLoading }] = useDeleteHubRoleMutation();
  return (
    <Dialog
      open
      title={c.remove.title(role.name)}
      onOpenChange={o => {
        if (!o) onClose();
      }}
      footer={
        <>
          <DsButton variant="secondary" onClick={onClose}>
            {c.remove.cancel}
          </DsButton>
          <DsButton
            variant="danger"
            disabled={isLoading || alone.some(j => !takeovers[j.key])}
            onClick={() =>
              void runHubSaveOk(
                () => remove({ id: role.id, takeovers: takeoverList(alone, takeovers) }),
                c.remove.done(role.name),
              ).then(ok => ok && onClose())
            }
          >
            {c.remove.confirm}
          </DsButton>
        </>
      }
    >
      <div className="flex flex-col gap-4 text-base">
        {alone.length > 0 && (
          <>
            <p className="m-0">{alone.length === 1 ? c.remove.aloneOne : c.remove.aloneMany}</p>
            <Takeovers
              view={view}
              l={l}
              roleId={role.id}
              jobs={alone}
              value={takeovers}
              onChange={setTakeovers}
            />
          </>
        )}
        <p className="m-0 text-typography-700">{c.remove.keep}</p>
      </div>
    </Dialog>
  );
};
