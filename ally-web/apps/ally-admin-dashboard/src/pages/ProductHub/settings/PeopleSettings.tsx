import React, { useState } from "react";

import { ChevronRight } from "@carbon/icons-react";

import { RowButton } from "@ally-ui-mono/design-system";
import { SelectItem } from "@ally-ui-mono/ui-shared";
import {
  type HubJob,
  type HubRole,
  type HubRolesView,
  useGetHubRolesQuery,
  useUpdateHubGeneralMutation,
} from "@api/productHub";

import { peopleCopy as c } from "../copy";
import { Button } from "../HubButton";
import { InlineLoading, Select } from "../HubControls";
import { HubLoadFailed } from "../hubLive";
import { usePhone } from "../usePhone";
import { runHubSave } from "./feedback";
import { holderKey, isOrdered, jobName, jobsOf, labels, type PeopleLabels } from "./people.rules";
import { DeleteRole, JobPanel, RolePanel } from "./PeoplePanels";
import { HolderChip, HubOff } from "./PeopleParts";
import { SettingsCard, SettingsHead } from "./SettingsParts";

const DAYS = Array.from({ length: 20 }, (_, i) => i + 1);
const GROUPS = ["decides", "answers", "told", "settings"] as const;

type Open = { job: HubJob } | { role: HubRole | null } | { remove: HubRole };

/** A row: its name and what it holds, with Edit; on a phone, one line to tap. */
const Row: React.FC<{
  testId: string;
  name: string;
  /** Under the name: how many jobs a role does. */
  note?: string;
  /** On a phone: who, by first name. */
  short: React.ReactNode;
  readOnly: boolean;
  onOpen: () => void;
  children: React.ReactNode;
}> = ({ testId, name, note, short, readOnly, onOpen, children }) => {
  const phone = usePhone();
  if (phone) {
    const body = (
      <>
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="truncate text-base text-typography-900">{name}</span>
          <span className="truncate text-sm text-typography-700">{short}</span>
        </span>
        {!readOnly && <ChevronRight className="shrink-0 self-center" />}
      </>
    );
    return (
      <li data-testid={testId} className="border-0 border-t border-solid border-border-light py-1">
        {readOnly ? (
          <div className="flex w-full items-start px-3 py-2">{body}</div>
        ) : (
          <RowButton onClick={onOpen}>{body}</RowButton>
        )}
      </li>
    );
  }
  return (
    <li
      data-testid={testId}
      className="grid min-h-14 grid-cols-[minmax(160px,280px)_1fr_auto] items-center gap-4 border-0 border-t border-solid border-border-light py-2.5"
    >
      <span className="flex min-w-0 flex-col">
        <span className="text-base text-typography-900">{name}</span>
        {note && <span className="text-sm text-typography-700">{note}</span>}
      </span>
      <span className="flex min-w-0 flex-wrap items-center gap-2 text-base">{children}</span>
      {readOnly ? (
        <span />
      ) : (
        <Button kind="ghost" size="sm" aria-label={c.editNamed(name)} onClick={onOpen}>
          {c.edit}
        </Button>
      )}
    </li>
  );
};

const RoleRow: React.FC<{
  view: HubRolesView;
  l: PeopleLabels;
  role: HubRole;
  readOnly: boolean;
  onOpen: () => void;
}> = ({ view, l, role, readOnly, onOpen }) => {
  const off = (id: number) => !l.person(id).hubOn;
  return (
    <Row
      testId={`hub-role-${role.id}`}
      name={role.name}
      note={c.roles.jobs(jobsOf(view, role.id).length)}
      short={
        role.userIds.map(id => `${l.first(id)}${off(id) ? ` (${c.hubOff})` : ""}`).join(", ") ||
        c.nobody
      }
      readOnly={readOnly}
      onOpen={onOpen}
    >
      {role.userIds.length ? (
        role.userIds.map((id, i) => (
          <span key={id} className="inline-flex items-center gap-1.5">
            {l.name(id)}
            {off(id) && <HubOff />}
            {i < role.userIds.length - 1 && <span aria-hidden="true">·</span>}
          </span>
        ))
      ) : (
        <span className="text-typography-700">{c.nobody}</span>
      )}
    </Row>
  );
};

/** How long a question waits for one person before the next is asked. Saves at once. */
const NextAfter: React.FC<{ days: number; readOnly: boolean }> = ({ days, readOnly }) => {
  const phone = usePhone();
  const [save, { isLoading }] = useUpdateHubGeneralMutation();
  return (
    <li className="flex min-h-14 flex-wrap items-center gap-x-4 gap-y-2 border-0 border-t border-solid border-border-light py-2.5">
      <span className="text-base">{phone ? c.work.nextAfterShort : c.work.nextAfter}</span>
      <div className="w-[200px]">
        <Select
          id="hub-reminder-days"
          labelText={c.work.nextAfter}
          hideLabel
          size="sm"
          value={String(days)}
          disabled={readOnly || isLoading}
          onChange={(e: React.ChangeEvent<HTMLSelectElement>) => {
            const reminderWorkingDays = Number(e.target.value);
            if (reminderWorkingDays !== days)
              void runHubSave(() => save({ reminderWorkingDays }), c.saved);
          }}
        >
          {DAYS.map(n => (
            <SelectItem key={n} value={String(n)} text={c.work.days(n)} />
          ))}
        </Select>
      </div>
    </li>
  );
};

/** Settings › People (12-25, canvas): roles and who is in them, then who does each job. */
export const PeopleSettings: React.FC = () => {
  const { data: view, error, refetch } = useGetHubRolesQuery();
  const [open, setOpen] = useState<Open | null>(null);
  const close = () => setOpen(null);

  if (!view) {
    if (!error) return <InlineLoading description={c.loading} />;
    // A server from before roles has no such page to read.
    return (error as { status?: unknown }).status === 404 ? (
      <p role="alert" className="m-0 text-base">
        {c.oldServer}
      </p>
    ) : (
      <HubLoadFailed label={c.failed} onRetry={refetch} />
    );
  }
  const l = labels(view);
  const readOnly = !view.canEdit;
  const [before, between, after] = c.roles.filled;

  return (
    <div className="flex flex-col gap-4" data-testid="hub-settings-people">
      <SettingsHead title={c.title} intro={c.intro} />
      <SettingsCard
        title={c.roles.title}
        testId="hub-roles"
        aside={
          !readOnly && (
            <Button kind="tertiary" size="sm" onClick={() => setOpen({ role: null })}>
              {c.roles.add}
            </Button>
          )
        }
      >
        <ul className="m-0 flex list-none flex-col p-0">
          {view.roles.map(role => (
            <RoleRow
              key={role.id}
              view={view}
              l={l}
              role={role}
              readOnly={readOnly}
              onOpen={() => setOpen({ role })}
            />
          ))}
        </ul>
        {!view.roles.length && <p className="m-0 text-base">{c.roles.none}</p>}
        <p className="m-0 text-sm text-typography-700">
          {before}
          <strong className="font-semibold">{c.autos.idea_owner}</strong>
          {between}
          <strong className="font-semibold">{c.autos.opportunity_leader}</strong>
          {after}
        </p>
      </SettingsCard>

      <SettingsCard title={c.work.title} testId="hub-jobs">
        {GROUPS.map(group => (
          <section key={group} aria-label={c.work.groups[group].title}>
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 pb-2">
              <h4 className="m-0 text-base font-semibold">{c.work.groups[group].title}</h4>
              <span className="text-sm text-typography-700">{c.work.groups[group].about}</span>
            </div>
            <ul className="m-0 flex list-none flex-col p-0">
              {view.jobs
                .filter(j => j.group === group)
                .map(job => {
                  const note = job.key === "own_agent_ideas" ? ` (${c.work.firstListed})` : "";
                  return (
                    <Row
                      key={job.key}
                      testId={`hub-job-${job.key}`}
                      name={jobName(job)}
                      short={
                        job.holders.map(l.holder).join(isOrdered(job) ? ", then " : ", ") + note
                      }
                      readOnly={readOnly}
                      onOpen={() => setOpen({ job })}
                    >
                      {job.holders.map(h => (
                        <HolderChip key={holderKey(h)} holder={h} l={l} />
                      ))}
                      {note && (
                        <span className="text-sm text-typography-700">{c.work.firstListed}</span>
                      )}
                    </Row>
                  );
                })}
              {group === "answers" && (
                <NextAfter days={view.reminderWorkingDays} readOnly={readOnly} />
              )}
            </ul>
          </section>
        ))}
      </SettingsCard>

      {open && "job" in open && <JobPanel view={view} l={l} job={open.job} onClose={close} />}
      {open && "role" in open && (
        <RolePanel
          view={view}
          l={l}
          role={open.role}
          onRemove={remove => setOpen({ remove })}
          onClose={close}
        />
      )}
      {open && "remove" in open && (
        <DeleteRole view={view} l={l} role={open.remove} onClose={close} />
      )}
    </div>
  );
};
