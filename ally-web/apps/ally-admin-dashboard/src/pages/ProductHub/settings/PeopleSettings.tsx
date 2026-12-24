import React, { useMemo, useState } from "react";

import { Button as DsButton, Select as DsSelect } from "@ally-ui-mono/design-system";
import { SelectItem } from "@ally-ui-mono/ui-shared";
import {
  HubDecision,
  HubExpertiseTag,
  HubHolder,
  HubHolderInput,
  HubPersonRef,
  hubErrorMessage,
  HubSettings,
  useCreateHubTagMutation,
  useGetHubPeopleOptionsQuery,
  useSetHubDecisionMutation,
  useSetHubTagPeopleMutation,
  useUpdateHubGeneralMutation,
  useUpdateHubTagMutation,
} from "@api/productHub";

import { Button } from "../HubButton";
import { Checkbox, TextInput, Select, Modal } from "../HubControls";
import { pickerLabeller } from "../pickerLabels";
import { keyFromName, runHubSave } from "./feedback";
import { SaveNotice, type SaveNoticeState } from "./SaveNotice";
import { SettingsCard, SettingsHead, SettingsSaveBar } from "./SettingsParts";
import {
  decisionLabel,
  hubCopy,
  liveCopy,
  ownerDecisionCopy,
  personName,
  roleLabel,
} from "../copy";
import { HubLoadFailed } from "../hubLive";
import { usePhone } from "../usePhone";

/** Radix Select cannot hold an empty value: "All" is this stand-in. */
const NONE = "__none";

const p = hubCopy.people;
const od = ownerDecisionCopy.settings;
const REMINDER_DAYS = Array.from({ length: 20 }, (_, i) => i + 1);

// ---------------------------------------------------------------------------------- decisions

/** A holder as one select value: `role:product_owner` or `person:12`. */
export const holderValue = (h: HubHolder | null | undefined): string =>
  !h ? "" : h.kind === "role" ? `role:${h.role}` : `person:${h.person?.userId}`;

export const holderFromValue = (value: string): HubHolderInput | null => {
  const [kind, rest] = value.split(":");
  if (kind === "role" && rest) return { kind: "role", role: rest as HubHolderInput["role"] };
  if (kind === "person" && rest) return { kind: "person", userId: Number(rest) };
  return null;
};

/** Everyone who can be picked, plus anyone already named who is no longer in the list. */
const withNamed = (options: HubPersonRef[], named: (HubPersonRef | null | undefined)[]) => {
  const ids = new Set(options.map(o => o.userId));
  // One person can be named more than once (an owner who also decides something).
  const extra = named.filter(
    (n): n is HubPersonRef => !!n && !ids.has(n.userId) && !!ids.add(n.userId),
  );
  return [...options, ...extra];
};

const HolderSelect: React.FC<{
  id: string;
  label: string;
  decision: HubDecision;
  value: string;
  people: HubPersonRef[];
  labelOf: (person: HubPersonRef) => string;
  allowNone?: boolean;
  disabled: boolean;
  onChange: (value: string) => void;
}> = ({ id, label, decision, value, people, labelOf, allowNone, disabled, onChange }) => (
  <Select
    id={id}
    labelText={label}
    hideLabel
    size="sm"
    value={value}
    disabled={disabled}
    onChange={(e: React.ChangeEvent<HTMLSelectElement>) => onChange(e.target.value)}
  >
    {allowNone && <SelectItem value="" text={p.noBackup} />}
    {decision.allowedRoles.map(role => (
      <SelectItem key={role} value={`role:${role}`} text={roleLabel[role]} />
    ))}
    {people.map(person => (
      <SelectItem key={person.userId} value={`person:${person.userId}`} text={labelOf(person)} />
    ))}
  </Select>
);

/** A holder as this page shows it: who really decides, whatever the old leader switch said. */
const shownHolder = (d: HubDecision) =>
  holderValue(d.key === "assign_leader" ? (d.effectiveHolder ?? d.holder) : d.holder);

/** People picked by name, each with Remove, and a picker to add one. */
const PeopleList: React.FC<{
  id: string;
  ids: number[];
  people: HubPersonRef[];
  labelOf: (person: HubPersonRef) => string;
  addLabel: string;
  removeLabel: (name: string) => string;
  none?: string;
  /** How few may stay: the last ones have no Remove. */
  min?: number;
  readOnly: boolean;
  onChange: (ids: number[]) => void;
}> = ({ id, ids, people, labelOf, addLabel, removeLabel, none, min = 0, readOnly, onChange }) => {
  const nameOf = (userId: number) => {
    const person = people.find(x => x.userId === userId);
    return person ? labelOf(person) : `#${userId}`;
  };
  return (
    <div className="flex max-w-[480px] flex-col gap-2" data-testid={id}>
      <ul className="m-0 flex list-none flex-col p-0">
        {ids.map(userId => (
          <li
            key={userId}
            className="flex min-h-10 items-center justify-between gap-3 border-0 border-b border-solid border-border-light text-sm"
          >
            <span className="min-w-0 truncate">{nameOf(userId)}</span>
            {!readOnly && ids.length > min && (
              <Button
                kind="ghost"
                size="sm"
                aria-label={removeLabel(nameOf(userId))}
                onClick={() => onChange(ids.filter(x => x !== userId))}
              >
                {od.remove}
              </Button>
            )}
          </li>
        ))}
        {!ids.length && none && <li className="text-sm text-typography-700">{none}</li>}
      </ul>
      {!readOnly && (
        <Select
          id={`${id}-add`}
          labelText={addLabel}
          hideLabel
          value=""
          onChange={(e: React.ChangeEvent<HTMLSelectElement>) => {
            const userId = Number(e.target.value);
            if (userId) onChange([...ids, userId]);
          }}
        >
          <SelectItem value="" text={addLabel} />
          {people
            .filter(x => !ids.includes(x.userId))
            .map(person => (
              <SelectItem
                key={person.userId}
                value={String(person.userId)}
                text={labelOf(person)}
              />
            ))}
        </Select>
      )}
    </div>
  );
};

/** What one person can change on this page before saving; only what was changed is held. */
interface PeopleEdits {
  owners?: number[];
  agentOwner?: string;
  watchers?: number[];
  reminder?: string;
  decisions: Record<string, { by?: string; backup?: string }>;
}
const NO_EDITS: PeopleEdits = { decisions: {} };
const idsOf = (people: (HubPersonRef | null)[] | undefined) =>
  (people ?? []).filter((w): w is HubPersonRef => !!w).map(w => w.userId);
const sameIds = (a: number[], b: number[]) => a.join() === b.join();

const DecidingSections: React.FC<{
  settings: HubSettings;
  people: HubPersonRef[];
  readOnly: boolean;
}> = ({ settings, people, readOnly }) => {
  const [updateGeneral] = useUpdateHubGeneralMutation();
  const [setDecision] = useSetHubDecisionMutation();
  const [edits, setEdits] = useState<PeopleEdits>(NO_EDITS);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<SaveNoticeState | null>(null);
  const { general, decisions } = settings;
  const edit = (patch: Partial<PeopleEdits>) => {
    setNotice(null);
    setEdits(prev => ({ ...prev, ...patch }));
  };

  const saved = {
    owners: idsOf(general.decisionOwners),
    agentOwner: general.productOwner ? String(general.productOwner.userId) : "",
    watchers: idsOf(general.buildWatchers),
    reminder: String(general.reminderWorkingDays),
  };
  const owners = edits.owners ?? saved.owners;
  const agentOwner = edits.agentOwner ?? saved.agentOwner;
  const watchers = edits.watchers ?? saved.watchers;
  const reminder = edits.reminder ?? saved.reminder;
  const rows = decisions.map(d => {
    const was = { by: shownHolder(d), backup: holderValue(d.backup) };
    const now = { ...was, ...edits.decisions[d.key] };
    return { d, now, changed: now.by !== was.by || now.backup !== was.backup };
  });

  const generalPatch = {
    ...(sameIds(owners, saved.owners) ? {} : { decisionOwnerUserIds: owners }),
    ...(agentOwner === saved.agentOwner
      ? {}
      : { productOwnerUserId: agentOwner ? Number(agentOwner) : null }),
    ...(sameIds(watchers, saved.watchers) ? {} : { buildWatcherUserIds: watchers }),
    ...(reminder === saved.reminder ? {} : { reminderWorkingDays: Number(reminder) }),
  };
  const generalChanged = Object.keys(generalPatch).length > 0;
  const dirty = generalChanged || rows.some(x => x.changed);
  const clash = rows.find(x => x.changed && x.now.backup && x.now.backup === x.now.by);

  const pickable = withNamed(people, [
    general.productOwner,
    ...(general.buildWatchers ?? []),
    ...(general.decisionOwners ?? []),
    ...decisions.flatMap(d => [d.holder?.person, d.backup?.person]),
  ]);
  const labelOf = pickerLabeller(pickable);

  // Audit #9: a decision nobody can make is a dead end; say so on the row, and beside the owner
  // when that is why.
  const reaches = (value: string) =>
    value !== "" && (value !== "role:product_owner" || agentOwner !== "");
  const decidesNobody = (x: (typeof rows)[number]) => !reaches(x.now.by) && !reaches(x.now.backup);
  const waitingOnOwner = agentOwner ? 0 : rows.filter(decidesNobody).length;

  const onSave = async () => {
    setSaving(true);
    setNotice(null);
    try {
      if (generalChanged) await updateGeneral(generalPatch).unwrap();
      for (const x of rows) {
        const holder = holderFromValue(x.now.by);
        if (!x.changed || !holder) continue;
        await setDecision({ key: x.d.key, holder, backup: holderFromValue(x.now.backup) }).unwrap();
      }
      setNotice({ kind: "success", text: hubCopy.settings.saved });
    } catch (e) {
      // What did save is now what is saved; the rest stays on the page to try again.
      setNotice({ kind: "error", text: hubErrorMessage(e, hubCopy.settings.saveFailed) });
    } finally {
      setSaving(false);
    }
  };
  const editRow = (key: string, patch: { by?: string; backup?: string }) =>
    edit({
      decisions: { ...edits.decisions, [key]: { ...edits.decisions[key], ...patch } },
    });

  return (
    <>
      <SettingsSaveBar
        dirty={dirty && !readOnly}
        problem={clash ? p.backupIsSame(decisionLabel[clash.d.key]) : null}
        saving={saving}
        onSave={() => void onSave()}
        onDiscard={() => {
          setEdits(NO_EDITS);
          setNotice(null);
        }}
      />
      {notice && (
        <SaveNotice notice={notice} onClose={() => setNotice(null)} testId="hub-people-notice" />
      )}
      <SettingsCard title={od.title} about={general.decisionOwners ? p.ownersAbout : undefined}>
        {general.decisionOwners && (
          <PeopleList
            id="hub-decision-owners"
            ids={owners}
            people={pickable}
            labelOf={labelOf}
            addLabel={od.add}
            removeLabel={name => `${od.remove} ${name}`}
            min={1}
            readOnly={readOnly}
            onChange={ids => edit({ owners: ids })}
          />
        )}
        <div className="flex max-w-[480px] flex-col gap-1">
          <Select
            id="hub-product-owner"
            labelText={p.agentIdeasOwner}
            value={agentOwner}
            disabled={readOnly}
            onChange={(e: React.ChangeEvent<HTMLSelectElement>) =>
              edit({ agentOwner: e.target.value })
            }
          >
            <SelectItem value="" text={p.nobody} />
            {pickable.map(person => (
              <SelectItem
                key={person.userId}
                value={String(person.userId)}
                text={labelOf(person)}
              />
            ))}
          </Select>
          <span className="text-xs text-typography-700">{p.agentIdeasOwnerNote}</span>
          {waitingOnOwner > 0 && (
            <span className="text-sm text-destructive-600" data-testid="hub-owner-needed">
              {p.ownerNeeded(waitingOnOwner)}
            </span>
          )}
        </div>
      </SettingsCard>

      <SettingsCard title={p.whoDecides}>
        {/* Below md each decision stacks: its name, then its two pickers, each with its label. */}
        <table className="w-full table-fixed border-collapse text-sm max-md:block">
          <thead className="max-md:hidden">
            <tr className="bg-gray-200 text-left">
              <th className="w-[40%] px-4 py-2.5 font-semibold">{p.decisionColumns.decision}</th>
              <th className="w-[30%] px-3 py-2.5 font-semibold">{p.decisionColumns.decidedBy}</th>
              <th className="w-[30%] px-3 py-2.5 font-semibold">{p.decisionColumns.backup}</th>
            </tr>
          </thead>
          <tbody className="max-md:block">
            {rows.map(x => (
              <tr
                key={x.d.key}
                className="border-0 border-b border-solid border-border-light max-md:flex max-md:flex-col max-md:gap-2 max-md:py-3"
              >
                <th scope="row" className="px-4 py-1.5 text-left font-normal max-md:p-0">
                  {decisionLabel[x.d.key]}
                  {decidesNobody(x) && (
                    <span
                      role="note"
                      data-testid={`hub-decision-nobody-${x.d.key}`}
                      className="block text-xs text-destructive-600"
                    >
                      {p.noOneDecides}
                    </span>
                  )}
                </th>
                <td className="px-3 py-1.5 max-md:p-0">
                  <span aria-hidden className="text-xs text-typography-700 md:hidden">
                    {p.decisionColumns.decidedBy}
                  </span>
                  <HolderSelect
                    id={`hub-decision-${x.d.key}`}
                    label={`${decisionLabel[x.d.key]}: ${p.decisionColumns.decidedBy}`}
                    decision={x.d}
                    value={x.now.by}
                    people={pickable}
                    labelOf={labelOf}
                    disabled={readOnly}
                    onChange={by => editRow(x.d.key, { by })}
                  />
                </td>
                <td className="px-3 py-1.5 max-md:p-0">
                  <span aria-hidden className="text-xs text-typography-700 md:hidden">
                    {p.decisionColumns.backup}
                  </span>
                  <HolderSelect
                    id={`hub-decision-backup-${x.d.key}`}
                    label={`${decisionLabel[x.d.key]}: ${p.decisionColumns.backup}`}
                    decision={x.d}
                    value={x.now.backup}
                    people={pickable}
                    labelOf={labelOf}
                    allowNone
                    disabled={readOnly}
                    onChange={backup => editRow(x.d.key, { backup })}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </SettingsCard>

      <SettingsCard title={p.whoIsTold} about={p.whoIsToldAbout}>
        <PeopleList
          id="hub-build-watchers"
          ids={watchers}
          people={pickable}
          labelOf={labelOf}
          addLabel={p.alsoTell}
          removeLabel={p.buildWatchersRemove}
          none={p.nobodyElseTold}
          readOnly={readOnly}
          onChange={ids => edit({ watchers: ids })}
        />
        <div className="flex max-w-[480px] flex-col gap-1">
          <Select
            id="hub-reminder-days"
            labelText={p.remindAfter}
            value={reminder}
            disabled={readOnly}
            onChange={(e: React.ChangeEvent<HTMLSelectElement>) =>
              edit({ reminder: e.target.value })
            }
          >
            {REMINDER_DAYS.map(n => (
              <SelectItem key={n} value={String(n)} text={p.workingDays(n)} />
            ))}
          </Select>
          <span className="text-xs text-typography-700">{p.remindNote}</span>
        </div>
      </SettingsCard>
    </>
  );
};

// ---------------------------------------------------------------------------------- expertise

interface PersonRow {
  userId: number;
  name: string;
  /** The tags this person holds, in tag order, with their areas and whether they are asked first. */
  tags: { tag: HubExpertiseTag; areas: string[]; isDefault: boolean }[];
}

/** People and their tags, from the tags' own lists (the API is per tag). */
export const peopleRows = (tags: HubExpertiseTag[]): PersonRow[] => {
  const byId = new Map<number, PersonRow>();
  tags
    .filter(t => !t.archived)
    .forEach(tag =>
      tag.people.forEach(person => {
        const row = byId.get(person.userId) ?? {
          userId: person.userId,
          name: personName(person),
          tags: [],
        };
        row.tags.push({ tag, areas: person.areas, isDefault: person.isDefault });
        byId.set(person.userId, row);
      }),
    );
  const rows = [...byId.values()];
  const labelOf = pickerLabeller(rows, r => r.name);
  return rows.map(r => ({ ...r, name: labelOf(r) })).sort((a, b) => a.name.localeCompare(b.name));
};

/** A tag's new people list after one person's change: keep their place, add them last, or drop them. */
export const nextTagPeople = (
  tag: HubExpertiseTag,
  userId: number,
  holds: boolean,
  areas: string[],
): { userId: number; areas: string[] }[] => {
  const list = tag.people.map(person => ({ userId: person.userId, areas: person.areas }));
  const at = list.findIndex(person => person.userId === userId);
  if (!holds) return list.filter(person => person.userId !== userId);
  if (at >= 0) {
    list[at] = { userId, areas };
    return list;
  }
  return [...list, { userId, areas }];
};

const parseAreas = (text: string): string[] =>
  text
    .split(",")
    .map(a => a.trim())
    .filter(Boolean);

const PersonDialog: React.FC<{
  open: boolean;
  person: PersonRow | null;
  tags: HubExpertiseTag[];
  people: HubPersonRef[];
  onClose: () => void;
}> = ({ open, person, tags, people, onClose }) => {
  const labelOf = pickerLabeller(people);
  const [setPeople, state] = useSetHubTagPeopleMutation();
  const [userId, setUserId] = useState<number | null>(person?.userId ?? null);
  const [draft, setDraft] = useState<Record<string, { holds: boolean; areas: string }>>(() =>
    Object.fromEntries(
      tags.map(tag => {
        const held = person?.tags.find(t => t.tag.id === tag.id);
        return [tag.id, { holds: !!held, areas: (held?.areas ?? []).join(", ") }];
      }),
    ),
  );

  const save = async () => {
    if (userId == null) return;
    for (const tag of tags) {
      const want = draft[tag.id];
      const had = tag.people.find(x => x.userId === userId);
      const areas = parseAreas(want.areas);
      const same =
        !!had === want.holds && (!had || JSON.stringify(had.areas) === JSON.stringify(areas));
      if (same) continue;
      const ok = await runHubSave(() =>
        setPeople({ id: tag.id, people: nextTagPeople(tag, userId, want.holds, areas) }),
      );
      if (ok === undefined) return;
    }
    onClose();
  };

  return (
    <Modal
      open={open}
      modalHeading={person ? p.editPerson(person.name) : p.addPerson}
      primaryButtonText={hubCopy.settings.save}
      secondaryButtonText={hubCopy.settings.cancel}
      primaryButtonDisabled={userId == null || state.isLoading}
      onRequestSubmit={() => void save()}
      onRequestClose={onClose}
      size="sm"
    >
      <div className="flex flex-col gap-4">
        {!person && (
          <Select
            id="hub-person-pick"
            labelText={p.personLabel}
            value={userId == null ? "" : String(userId)}
            onChange={(e: React.ChangeEvent<HTMLSelectElement>) =>
              setUserId(e.target.value ? Number(e.target.value) : null)
            }
          >
            <SelectItem value="" text={p.choosePerson} />
            {people.map(x => (
              <SelectItem key={x.userId} value={String(x.userId)} text={labelOf(x)} />
            ))}
          </Select>
        )}
        <fieldset className="flex flex-col gap-3">
          <legend className="mb-2 text-base font-medium">{p.columns.expertise}</legend>
          {tags.map(tag => (
            <div key={tag.id} className="flex flex-col gap-1">
              <Checkbox
                id={`hub-person-tag-${tag.id}`}
                labelText={tag.name}
                checked={draft[tag.id]?.holds ?? false}
                onChange={(_e: unknown, { checked }: { checked: boolean }) =>
                  setDraft(d => ({ ...d, [tag.id]: { ...d[tag.id], holds: checked } }))
                }
              />
              {draft[tag.id]?.holds && (
                <TextInput
                  id={`hub-person-areas-${tag.id}`}
                  labelText={p.areasLabel}
                  helperText={p.areasHint}
                  size="sm"
                  value={draft[tag.id].areas}
                  onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                    setDraft(d => ({ ...d, [tag.id]: { ...d[tag.id], areas: e.target.value } }))
                  }
                />
              )}
            </div>
          ))}
        </fieldset>
      </div>
    </Modal>
  );
};

const NewTagDialog: React.FC<{ open: boolean; onClose: () => void }> = ({ open, onClose }) => {
  const [createTag, state] = useCreateHubTagMutation();
  const [name, setName] = useState("");
  const key = keyFromName(name);
  return (
    <Modal
      open={open}
      modalHeading={p.newTag}
      primaryButtonText={hubCopy.settings.save}
      secondaryButtonText={hubCopy.settings.cancel}
      primaryButtonDisabled={!key || state.isLoading}
      onRequestSubmit={async () => {
        const ok = await runHubSave(() => createTag({ key, name: name.trim() }));
        if (ok) {
          setName("");
          onClose();
        }
      }}
      onRequestClose={onClose}
      size="xs"
    >
      <TextInput
        id="hub-new-tag-name"
        labelText={p.tagName}
        value={name}
        maxLength={120}
        onChange={(e: React.ChangeEvent<HTMLInputElement>) => setName(e.target.value)}
      />
    </Modal>
  );
};

const ExpertiseSection: React.FC<{
  tags: HubExpertiseTag[];
  people: HubPersonRef[];
  readOnly: boolean;
}> = ({ tags, people, readOnly }) => {
  const active = tags.filter(t => !t.archived);
  const rows = useMemo(() => peopleRows(tags), [tags]);
  const [filter, setFilter] = useState<string | null>(null);
  const [editing, setEditing] = useState<PersonRow | "new" | null>(null);
  const [newTag, setNewTag] = useState(false);
  const [setPeople] = useSetHubTagPeopleMutation();
  const [updateTag] = useUpdateHubTagMutation();
  const filterTag = active.find(t => t.id === filter) ?? null;
  const shown = filterTag ? rows.filter(r => r.tags.some(t => t.tag.id === filterTag.id)) : rows;

  const askFirst = (tag: HubExpertiseTag, userId: number) => {
    const list = tag.people.map(x => ({ userId: x.userId, areas: x.areas }));
    const moved = [
      ...list.filter(x => x.userId === userId),
      ...list.filter(x => x.userId !== userId),
    ];
    void runHubSave(() => setPeople({ id: tag.id, people: moved }));
  };

  const phone = usePhone();
  const chip = (key: string | null, label: string, count: number) => (
    <DsButton
      key={key ?? "all"}
      variant={filter === key ? "primary" : "secondary"}
      size="sm"
      aria-pressed={filter === key}
      onClick={() => setFilter(key)}
    >
      {label} · {count}
    </DsButton>
  );

  return (
    <section aria-label={p.whoKnows} className="border border-solid border-border-medium bg-white">
      <div className="flex flex-wrap items-center gap-3 px-5 py-4">
        <div className="min-w-0 flex-auto">
          <h3 className="m-0 text-lg font-semibold">{p.whoKnows}</h3>
          <p className="m-0 mt-1 text-sm text-typography-700">{p.whoKnowsAbout}</p>
        </div>
        {!readOnly && (
          <div className="flex flex-wrap gap-2">
            <Button kind="tertiary" size="md" onClick={() => setNewTag(true)}>
              {p.addTag}
            </Button>
            <Button kind="tertiary" size="md" onClick={() => setEditing("new")}>
              {p.addPerson}
            </Button>
          </div>
        )}
      </div>
      {/* Never wraps: the tags scroll sideways in their own row. 12-18: on a phone, one select
          with the same choices and counts, so nothing scrolls sideways. */}
      {phone ? (
        <div className="px-4 pb-4" data-testid="hub-tag-filter">
          <label className="flex items-center gap-3 text-sm text-typography-700">
            {p.tagFilter}
            <span className="min-w-0 flex-1">
              <DsSelect
                aria-label={p.tagFilter}
                value={filter ?? NONE}
                onValueChange={v => setFilter(v === NONE ? null : v)}
                options={[
                  { value: NONE, label: `${p.all} · ${rows.length}` },
                  ...active.map(tag => ({
                    value: tag.id,
                    label: `${tag.name} · ${tag.people.length}`,
                  })),
                ]}
              />
            </span>
          </label>
        </div>
      ) : (
        <div
          role="toolbar"
          aria-label={p.tagFilter}
          data-testid="hub-tag-filter"
          className="flex gap-2 overflow-x-auto whitespace-nowrap px-5 pb-4"
        >
          {chip(null, p.all, rows.length)}
          {active.map(tag => chip(tag.id, tag.name, tag.people.length))}
        </div>
      )}
      <div className="relative overflow-x-auto">
        {/* Below md the areas column goes (the person's dialog shows them) and the rest fits. */}
        <table className="w-full border-collapse text-base md:min-w-[680px]">
          <thead>
            <tr className="bg-gray-200 text-left">
              <th className="px-5 py-2.5 font-semibold max-md:px-4">{p.columns.person}</th>
              <th className="px-3 py-2.5 font-semibold">{p.columns.expertise}</th>
              <th className="px-3 py-2.5 font-semibold max-md:hidden">{p.columns.areas}</th>
              {!readOnly && (
                <th className="px-3 py-2.5 pr-5">
                  <span className="sr-only">{p.edit}</span>
                </th>
              )}
            </tr>
          </thead>
          <tbody>
            {shown.length === 0 && (
              <tr className="border-t border-border-light">
                <td colSpan={4} className="px-5 py-4 text-typography-700">
                  {filterTag ? p.noPeopleForTag(filterTag.name) : p.noPeople}
                </td>
              </tr>
            )}
            {shown.map(row => {
              const held = filterTag ? row.tags.find(t => t.tag.id === filterTag.id) : null;
              const areas = held ? held.areas : [...new Set(row.tags.flatMap(t => t.areas))];
              return (
                <tr key={row.userId} className="border-t border-border-light">
                  <td className="whitespace-nowrap px-5 py-3 max-md:px-4">
                    {row.name}
                    {held?.isDefault && (
                      <span className="ml-2 text-xs text-typography-700">
                        · {p.defaultFor(filterTag!.name)}
                      </span>
                    )}
                  </td>
                  <td
                    className="max-w-[280px] overflow-hidden text-ellipsis whitespace-nowrap px-3 py-3 max-md:max-w-[110px]"
                    title={row.tags.map(t => t.tag.name).join(", ")}
                  >
                    {row.tags.map(t => t.tag.name).join(", ")}
                  </td>
                  <td
                    className="max-w-[220px] overflow-hidden text-ellipsis whitespace-nowrap px-3 py-3 text-typography-700 max-md:hidden"
                    title={areas.length ? areas.join(", ") : p.everyArea}
                  >
                    {areas.length ? areas.join(", ") : p.everyArea}
                  </td>
                  {!readOnly && (
                    <td className="whitespace-nowrap px-3 py-2 pr-5 text-right max-md:pr-2">
                      {filterTag && held && !held.isDefault && (
                        <Button
                          kind="ghost"
                          size="sm"
                          title={p.makeDefaultHint}
                          onClick={() => askFirst(filterTag, row.userId)}
                        >
                          {p.makeDefault}
                        </Button>
                      )}
                      <Button kind="ghost" size="sm" onClick={() => setEditing(row)}>
                        {p.edit}
                      </Button>
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {!readOnly && filterTag && (
        <div className="border-t border-border-light px-5 py-3">
          <Button
            kind="ghost"
            size="sm"
            onClick={async () => {
              const ok = await runHubSave(() => updateTag({ id: filterTag.id, archived: true }));
              if (ok !== undefined) setFilter(null);
            }}
          >
            {p.archiveTag}
          </Button>
        </div>
      )}
      {editing && (
        <PersonDialog
          open
          person={editing === "new" ? null : editing}
          tags={active}
          people={people.filter(x => editing !== "new" || !rows.some(r => r.userId === x.userId))}
          onClose={() => setEditing(null)}
        />
      )}
      <NewTagDialog open={newTag} onClose={() => setNewTag(false)} />
    </section>
  );
};

/**
 * Settings › People (12-23, canvas; "People & decisions" until then): who decides, who gets told and
 * who knows about what. One Save for the first three; tags save from their own dialogs, as before.
 */
export const PeopleSettings: React.FC<{ settings: HubSettings; readOnly: boolean }> = ({
  settings,
  readOnly,
}) => {
  const { data: options = [], isError, refetch } = useGetHubPeopleOptionsQuery();
  return (
    <div className="relative flex flex-col gap-6" data-testid="hub-settings-people">
      <SettingsHead title={p.pageTitle} intro={p.pageIntro} />
      {/* Without the people list, the pickers can only show who is already named (audit #25). */}
      {isError && <HubLoadFailed label={liveCopy.peopleFailed} onRetry={refetch} />}
      <DecidingSections settings={settings} people={options} readOnly={readOnly} />
      <ExpertiseSection tags={settings.expertise} people={options} readOnly={readOnly} />
    </div>
  );
};
