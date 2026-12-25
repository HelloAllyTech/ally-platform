import React, { useState } from "react";

import { ArrowDown, ArrowUp, Close, User } from "@carbon/icons-react";

import { Button as DsButton, RowButton } from "@ally-ui-mono/design-system";
import { SelectItem } from "@ally-ui-mono/ui-shared";
import type { HubJob, HubJobHolder, HubRolesView } from "@api/productHub";

import { peopleCopy as c } from "../copy";
import { Select, TextInput } from "../HubControls";
import { holderFromKey, holderKey, jobName, type PeopleLabels } from "./people.rules";

/** Beside someone who can't open the Hub. */
export const HubOff: React.FC = () => (
  <span className="whitespace-nowrap text-sm text-warning-600">{c.hubOff}</span>
);

const CHIP = "inline-flex max-w-full items-center gap-1.5 px-2.5 py-1 text-sm";

/** A role (blue), one the Hub fills in (grey), or a person (outlined). */
export const HolderChip: React.FC<{ holder: HubJobHolder; l: PeopleLabels }> = ({ holder, l }) => {
  const name = <span className="truncate">{l.holder(holder)}</span>;
  if (holder.kind === "role")
    return <span className={`${CHIP} bg-primary-50 text-primary-700`}>{name}</span>;
  if (holder.kind === "auto")
    return <span className={`${CHIP} bg-gray-100 text-typography-900`}>{name}</span>;
  return (
    <span className="inline-flex max-w-full items-center gap-1.5">
      <span className={`${CHIP} border border-solid border-border-medium`}>
        <User className="shrink-0" />
        {name}
      </span>
      {!l.person(holder.userId).hubOn && <HubOff />}
    </span>
  );
};

const IconButton: React.FC<{
  label: string;
  disabled?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}> = ({ label, disabled, onClick, children }) => (
  <DsButton
    variant="ghost"
    size="sm"
    iconOnly
    icon={children}
    aria-label={label}
    title={label}
    disabled={disabled}
    onClick={onClick}
  />
);

export interface ListItem {
  key: string;
  name: string;
  /** Beside the name: a role's people. */
  note?: string;
  hubOff?: boolean;
  /** Always there: it can't be taken off. */
  fixed?: boolean;
}

/** What's on a list, in order: numbered with ↑ ↓ where the order is used. */
export const PickedList: React.FC<{
  label: string;
  items: ListItem[];
  ordered: boolean;
  onMove: (from: number, to: number) => void;
  onRemove: (index: number) => void;
}> = ({ label, items, ordered, onMove, onRemove }) => (
  <ol aria-label={label} className="m-0 flex list-none flex-col p-0">
    {items.map((x, i) => (
      <li
        key={x.key}
        className="flex min-h-12 items-center gap-2 border-0 border-b border-solid border-border-light text-base"
      >
        {ordered && <span className="w-5 shrink-0 text-typography-700">{i + 1}</span>}
        <span className="flex min-w-0 flex-1 items-baseline gap-2">
          <span className="truncate">{x.name}</span>
          {x.note && <span className="truncate text-sm text-typography-700">{x.note}</span>}
          {x.hubOff && <HubOff />}
        </span>
        {ordered && items.length > 1 && (
          <>
            <IconButton
              label={c.moveUp(x.name)}
              disabled={i === 0}
              onClick={() => onMove(i, i - 1)}
            >
              <ArrowUp />
            </IconButton>
            <IconButton
              label={c.moveDown(x.name)}
              disabled={i === items.length - 1}
              onClick={() => onMove(i, i + 1)}
            >
              <ArrowDown />
            </IconButton>
          </>
        )}
        {x.fixed ? (
          <span className="shrink-0 px-2 text-sm text-typography-700">{c.job.always}</span>
        ) : (
          <IconButton label={c.take(x.name)} onClick={() => onRemove(i)}>
            <Close />
          </IconButton>
        )}
      </li>
    ))}
  </ol>
);

export interface PickOption {
  key: string;
  name: string;
  note?: string;
  hubOff?: boolean;
}
export interface PickGroup {
  /** Left out when there is only one kind of thing to pick. */
  title?: string;
  options: PickOption[];
}

/** Type a name, or open the list, and pick one. The list sits under the box and pushes nothing off. */
export const AddPicker: React.FC<{
  id: string;
  label: string;
  groups: PickGroup[];
  onPick: (key: string) => void;
}> = ({ id, label, groups, onPick }) => {
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const wanted = q.trim().toLowerCase();
  const shown = groups
    .map(g => ({ ...g, options: g.options.filter(o => o.name.toLowerCase().includes(wanted)) }))
    .filter(g => g.options.length);
  const pick = (key: string) => {
    onPick(key);
    setQ("");
    setOpen(false);
  };
  return (
    <div
      onFocus={() => setOpen(true)}
      onBlur={e => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOpen(false);
      }}
    >
      <TextInput
        id={id}
        labelText={label}
        placeholder={c.job.search}
        value={q}
        autoComplete="off"
        onChange={(e: React.ChangeEvent<HTMLInputElement>) => {
          setQ(e.target.value);
          setOpen(true);
        }}
        onKeyDown={(e: React.KeyboardEvent) => {
          const first = shown[0]?.options[0];
          if (e.key === "Enter" && wanted && first) {
            e.preventDefault();
            pick(first.key);
          }
        }}
      />
      {open && (
        <div
          data-testid={`${id}-list`}
          className="max-h-72 overflow-y-auto border border-t-0 border-solid border-border-medium bg-white py-1"
        >
          {shown.map((g, i) => (
            <div key={g.title ?? i} role="group" aria-label={g.title ?? label}>
              {g.title && (
                <p className="m-0 px-3 pb-1 pt-2 text-xs text-typography-700">{g.title}</p>
              )}
              {g.options.map(o => (
                <RowButton
                  key={o.key}
                  // Safari doesn't focus a clicked button, so the box's blur would close the list first.
                  onMouseDown={e => e.preventDefault()}
                  onClick={() => pick(o.key)}
                >
                  <span className="min-w-0 flex-1 truncate text-base">{o.name}</span>
                  {o.hubOff ? (
                    <HubOff />
                  ) : (
                    o.note && <span className="shrink-0 text-sm text-typography-700">{o.note}</span>
                  )}
                </RowButton>
              ))}
            </div>
          ))}
          {!shown.length && <p className="m-0 px-3 py-2 text-sm">{c.job.noMatch(q.trim())}</p>}
        </div>
      )}
    </div>
  );
};

/** For each job a role did alone, who does it from now on. */
export const Takeovers: React.FC<{
  view: HubRolesView;
  l: PeopleLabels;
  roleId: string;
  jobs: HubJob[];
  value: Record<string, string>;
  onChange: (value: Record<string, string>) => void;
}> = ({ view, l, roleId, jobs, value, onChange }) => (
  <div className="flex flex-col gap-4">
    {jobs.map(job => {
      const options: HubJobHolder[] = [
        ...view.roles
          .filter(r => r.id !== roleId && r.userIds.length)
          .map(r => ({ kind: "role" as const, roleId: r.id })),
        ...job.autos
          .filter(a => a !== "opportunity_leader")
          .map(auto => ({ kind: "auto" as const, auto })),
        ...view.people
          .filter(p => p.canPick)
          .map(p => ({ kind: "person" as const, userId: p.userId })),
      ];
      const name = job.group === "decides" ? jobName(job) : c.usedFor(job.group, jobName(job));
      return (
        <div key={job.key} className="flex flex-col gap-1.5">
          <span className="text-base">{name}</span>
          <Select
            id={`hub-takeover-${job.key}`}
            labelText={c.remove.takesOver(name)}
            hideLabel
            size="md"
            value={value[job.key] ?? ""}
            onChange={(e: React.ChangeEvent<HTMLSelectElement>) =>
              onChange({ ...value, [job.key]: e.target.value })
            }
          >
            <SelectItem value="" text={c.remove.pick} />
            {options.map(h => (
              <SelectItem key={holderKey(h)} value={holderKey(h)} text={l.holder(h)} />
            ))}
          </Select>
        </div>
      );
    })}
  </div>
);

export const takeoverList = (jobs: HubJob[], value: Record<string, string>) =>
  jobs.flatMap(j => (value[j.key] ? [{ job: j.key, holder: holderFromKey(value[j.key]) }] : []));
