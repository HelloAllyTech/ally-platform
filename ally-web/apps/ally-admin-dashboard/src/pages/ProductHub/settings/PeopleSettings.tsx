import React, { useMemo, useState } from "react";

import { SelectItem } from "@ally-ui-mono/ui-shared";
import {
  HubDecision,
  HubExpertiseTag,
  HubHolder,
  HubHolderInput,
  HubPersonRef,
  HubSettings,
  useCreateHubTagMutation,
  useGetHubPeopleOptionsQuery,
  useSetHubDecisionMutation,
  useSetHubTagPeopleMutation,
  useUpdateHubGeneralMutation,
  useUpdateHubTagMutation,
} from "@api/productHub";
import { Toggle as CarbonToggle } from "@components/design-system-v2/adapters/Controls";

import { Button } from "../HubButton";
import { Checkbox, TextInput, Select, Modal } from "../HubControls";
import { pickerLabeller } from "../pickerLabels";
import { keyFromName, runHubSave, runHubSaveOk } from "./feedback";
import {
  decisionLabel,
  hubCopy,
  liveCopy,
  ownerDecisionCopy,
  personName,
  roleLabel,
} from "../copy";
import { HubLoadFailed, useHeldValue } from "../hubLive";
import { usePhone } from "../usePhone";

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

/** Whether a holder names someone today: a role of product owner names nobody without one. */
export const resolvesToSomeone = (
  h: HubHolder | null | undefined,
  productOwner: HubPersonRef | null | undefined,
): boolean =>
  !!h && (h.kind === "person" ? !!h.person : h.role !== "product_owner" || !!productOwner);

const holderText = (h: HubHolder | null | undefined): string =>
  !h ? "" : h.kind === "role" && h.role ? roleLabel[h.role] : personName(h.person);

/** Everyone who can be picked, plus anyone already named who is no longer in the list. */
const withNamed = (options: HubPersonRef[], named: (HubPersonRef | null | undefined)[]) => {
  const ids = new Set(options.map(o => o.userId));
  const extra = named.filter((n): n is HubPersonRef => !!n && !ids.has(n.userId));
  return [...options, ...extra];
};

const HolderSelect: React.FC<{
  id: string;
  label: string;
  decision: HubDecision;
  value: string;
  people: HubPersonRef[];
  /** The list's names, told apart where two share one (`pickerLabeller`). */
  labelOf: (person: HubPersonRef) => string;
  allowNone?: boolean;
  disabled: boolean;
  /** Resolves false when the save was refused: the pick goes back to what's saved. */
  onChange: (value: string) => unknown;
}> = ({ id, label, decision, value, people, labelOf, allowNone, disabled, onChange }) => {
  const held = useHeldValue(value);
  return (
    <HolderSelectView
      id={id}
      label={label}
      decision={decision}
      value={held.value}
      people={people}
      labelOf={labelOf}
      allowNone={allowNone}
      disabled={disabled}
      onChange={v => void held.hold(v, async () => onChange(v))}
    />
  );
};

const HolderSelectView: React.FC<{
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

const DecisionsSection: React.FC<{
  settings: HubSettings;
  people: HubPersonRef[];
  readOnly: boolean;
}> = ({ settings, people, readOnly }) => {
  const [updateGeneral, generalState] = useUpdateHubGeneralMutation();
  const [setDecision, decisionState] = useSetHubDecisionMutation();
  const busy = generalState.isLoading || decisionState.isLoading;
  const { general, decisions } = settings;
  const ownerName = personName(general.productOwner) || p.theProductOwner;
  const watcherIds = (general.buildWatchers ?? [])
    .filter((w): w is HubPersonRef => !!w)
    .map(w => w.userId);
  // HP11: the product owners who decide manual Opportunities (Settings' product owner alone when
  // ally-be has none listed).
  const deciderIds = (general.decisionOwners ?? [])
    .filter((w): w is HubPersonRef => !!w)
    .map(w => w.userId);
  const pickable = withNamed(people, [
    general.productOwner,
    ...(general.buildWatchers ?? []),
    ...(general.decisionOwners ?? []),
    ...decisions.flatMap(d => [d.holder?.person, d.backup?.person]),
  ]);
  const labelOf = pickerLabeller(pickable);
  // Each switch and select keeps what was picked on screen while it saves (audit 12-10 #17).
  const ownerPicks = useHeldValue(general.ownerAssignsLeaders);
  const readsMessages = useHeldValue(!!general.composerAgent);
  const reportsBugs = useHeldValue(!!general.composerReportsBugs);
  const researchWeb = useHeldValue(general.researchWebSearch !== false);
  const owner = useHeldValue(general.productOwner ? String(general.productOwner.userId) : "");
  const reminder = useHeldValue(String(general.reminderWorkingDays));

  const saveDecision = (
    d: HubDecision,
    holder: HubHolderInput | null,
    backup: HubHolderInput | null,
  ) => {
    if (!holder) return false;
    return runHubSaveOk(() => setDecision({ key: d.key, holder, backup }));
  };
  const currentInput = (h: HubHolder | null) => (h ? holderFromValue(holderValue(h)) : null);
  // Audit #9: a decision nobody can make is a dead end; say so on the row, and on the product
  // owner when that is why.
  const decidesNobody = (d: HubDecision) =>
    !resolvesToSomeone(d.effectiveHolder ?? d.holder, general.productOwner) &&
    !resolvesToSomeone(d.backup, general.productOwner);
  const waitingOnOwner = general.productOwner ? 0 : decisions.filter(decidesNobody).length;

  const row = (title: string, hint: React.ReactNode, control: React.ReactNode) => (
    <div className="flex flex-wrap items-center gap-4 border-t border-border-light px-5 py-4">
      <div className="min-w-0 flex-[999_1_360px]">
        <div className="text-md font-medium">{title}</div>
        <div className="mt-0.5 text-sm text-typography-700">{hint}</div>
      </div>
      {/* Never wider than the row: a wide control (the people picker) takes its own line. */}
      <div className="min-w-0 max-w-full shrink-0">{control}</div>
    </div>
  );

  return (
    <section aria-label={p.decisionsTitle} className="border border-border-light bg-white">
      <div className="px-5 py-4">
        <h2 className="m-0 text-xl font-medium">{p.decisionsTitle}</h2>
        <p className="m-0 mt-1 text-base text-typography-700">{p.decisionsIntro}</p>
      </div>
      {row(
        p.ownerPicksLeaders,
        general.ownerAssignsLeaders ? p.ownerPicksLeadersOn(ownerName) : p.ownerPicksLeadersOff,
        <CarbonToggle
          id="hub-owner-picks-leaders"
          // The row already shows this label: keep it for screen readers only, with Off/On beside
          // the switch. (Carbon's hideLabel would put the label in place of Off/On.)
          labelText={p.ownerPicksLeaders}
          className="[&_.cds--toggle\_\_label-text]:sr-only"
          labelA={p.off}
          labelB={p.on}
          toggled={ownerPicks.value}
          disabled={readOnly || busy}
          onToggle={(on: boolean) =>
            void ownerPicks.hold(on, () =>
              runHubSaveOk(() => updateGeneral({ ownerAssignsLeaders: on })),
            )
          }
        />,
      )}
      {row(
        p.readsMessages,
        general.composerAgent ? p.readsMessagesOn : p.readsMessagesOff,
        <CarbonToggle
          id="hub-composer-agent"
          labelText={p.readsMessages}
          className="[&_.cds--toggle\_\_label-text]:sr-only"
          labelA={p.off}
          labelB={p.on}
          toggled={readsMessages.value}
          disabled={readOnly || busy}
          onToggle={(on: boolean) =>
            void readsMessages.hold(on, () =>
              runHubSaveOk(() => updateGeneral({ composerAgent: on })),
            )
          }
        />,
      )}
      {/* Chunk 10l: "something's broken" on Home goes to Bug Hunter as a bug report. */}
      {row(
        p.reportsBugs,
        general.composerReportsBugs ? p.reportsBugsOn : p.reportsBugsOff,
        <CarbonToggle
          id="hub-composer-reports-bugs"
          labelText={p.reportsBugs}
          className="[&_.cds--toggle\_\_label-text]:sr-only"
          labelA={p.off}
          labelB={p.on}
          toggled={reportsBugs.value}
          disabled={readOnly || busy}
          onToggle={(on: boolean) =>
            void reportsBugs.hold(on, () =>
              runHubSaveOk(() => updateGeneral({ composerReportsBugs: on })),
            )
          }
        />,
      )}
      {/* Chunk 10o: an interview's deep pass may search the web (on unless turned off). */}
      {row(
        p.researchWeb,
        general.researchWebSearch !== false ? p.researchWebOn : p.researchWebOff,
        <CarbonToggle
          id="hub-research-web-search"
          labelText={p.researchWeb}
          className="[&_.cds--toggle\_\_label-text]:sr-only"
          labelA={p.off}
          labelB={p.on}
          toggled={researchWeb.value}
          disabled={readOnly || busy}
          onToggle={(on: boolean) =>
            void researchWeb.hold(on, () =>
              runHubSaveOk(() => updateGeneral({ researchWebSearch: on })),
            )
          }
        />,
      )}
      {row(
        p.productOwner,
        waitingOnOwner ? (
          <>
            {p.productOwnerHint}{" "}
            <span className="text-destructive-600" data-testid="hub-owner-needed">
              {p.ownerNeeded(waitingOnOwner)}
            </span>
          </>
        ) : (
          p.productOwnerHint
        ),
        <Select
          id="hub-product-owner"
          labelText={p.productOwner}
          hideLabel
          value={owner.value}
          disabled={readOnly || busy}
          onChange={(e: React.ChangeEvent<HTMLSelectElement>) => {
            const v = e.target.value;
            void owner.hold(v, () =>
              runHubSaveOk(() => updateGeneral({ productOwnerUserId: v ? Number(v) : null })),
            );
          }}
        >
          <SelectItem value="" text={p.nobody} />
          {pickable.map(person => (
            <SelectItem key={person.userId} value={String(person.userId)} text={labelOf(person)} />
          ))}
        </Select>,
      )}
      {general.decisionOwners &&
        row(
          od.title,
          od.intro,
          <div className="flex flex-col gap-2" data-testid="hub-decision-owners">
            <ul className="m-0 flex list-none flex-wrap gap-1.5 p-0">
              {general.decisionOwners.filter(Boolean).map(w => (
                <li
                  key={w!.userId}
                  className="flex items-center gap-1 bg-gray-100 px-2 py-1 text-sm text-typography-900"
                >
                  {labelOf(w!)}
                  {!readOnly && deciderIds.length > 1 && (
                    <button
                      type="button"
                      aria-label={`${od.remove} ${personName(w) || `#${w!.userId}`}`}
                      disabled={busy}
                      className="cursor-pointer border-0 bg-transparent p-0 text-typography-700"
                      onClick={() =>
                        void runHubSaveOk(() =>
                          updateGeneral({
                            decisionOwnerUserIds: deciderIds.filter(id => id !== w!.userId),
                          }),
                        )
                      }
                    >
                      ×
                    </button>
                  )}
                </li>
              ))}
            </ul>
            {!readOnly && (
              <Select
                id="hub-decision-owners-add"
                labelText={od.add}
                hideLabel
                value=""
                disabled={busy}
                onChange={(e: React.ChangeEvent<HTMLSelectElement>) => {
                  const v = Number(e.target.value);
                  if (!v) return;
                  void runHubSaveOk(() =>
                    updateGeneral({ decisionOwnerUserIds: [...deciderIds, v] }),
                  );
                }}
              >
                <SelectItem value="" text={od.add} />
                {pickable
                  .filter(x => !deciderIds.includes(x.userId))
                  .map(person => (
                    <SelectItem
                      key={person.userId}
                      value={String(person.userId)}
                      text={labelOf(person)}
                    />
                  ))}
              </Select>
            )}
            <span className="text-xs text-typography-700">{od.note}</span>
          </div>,
        )}
      {row(
        p.buildWatchers,
        p.buildWatchersHint,
        <div className="flex flex-col gap-2" data-testid="hub-build-watchers">
          <ul className="m-0 flex list-none flex-wrap gap-1.5 p-0">
            {(general.buildWatchers ?? []).filter(Boolean).map(w => (
              <li
                key={w!.userId}
                className="flex items-center gap-1 bg-gray-100 px-2 py-1 text-sm text-typography-900"
              >
                {labelOf(w!)}
                {!readOnly && (
                  <button
                    type="button"
                    aria-label={p.buildWatchersRemove(personName(w) || `#${w!.userId}`)}
                    disabled={busy}
                    className="cursor-pointer border-0 bg-transparent p-0 text-typography-700"
                    onClick={() =>
                      void runHubSaveOk(() =>
                        updateGeneral({
                          buildWatcherUserIds: watcherIds.filter(id => id !== w!.userId),
                        }),
                      )
                    }
                  >
                    ×
                  </button>
                )}
              </li>
            ))}
            {!watcherIds.length && (
              <li className="text-sm text-typography-700">{p.buildWatchersNone}</li>
            )}
          </ul>
          {!readOnly && (
            <Select
              id="hub-build-watchers-add"
              labelText={p.buildWatchersAdd}
              hideLabel
              value=""
              disabled={busy}
              onChange={(e: React.ChangeEvent<HTMLSelectElement>) => {
                const v = Number(e.target.value);
                if (!v) return;
                void runHubSaveOk(() => updateGeneral({ buildWatcherUserIds: [...watcherIds, v] }));
              }}
            >
              <SelectItem value="" text={p.buildWatchersAdd} />
              {pickable
                .filter(x => !watcherIds.includes(x.userId))
                .map(person => (
                  <SelectItem
                    key={person.userId}
                    value={String(person.userId)}
                    text={labelOf(person)}
                  />
                ))}
            </Select>
          )}
        </div>,
      )}
      {row(
        p.reminder,
        p.reminderHint,
        <Select
          id="hub-reminder-days"
          labelText={p.reminder}
          hideLabel
          value={reminder.value}
          disabled={readOnly || busy}
          onChange={(e: React.ChangeEvent<HTMLSelectElement>) => {
            const v = e.target.value;
            void reminder.hold(v, () =>
              runHubSaveOk(() => updateGeneral({ reminderWorkingDays: Number(v) })),
            );
          }}
        >
          {REMINDER_DAYS.map(n => (
            <SelectItem key={n} value={String(n)} text={p.workingDays(n)} />
          ))}
        </Select>,
      )}
      {/* Below md each decision stacks: its name, then its two pickers, each with its label. */}
      <div className="relative border-t border-border-light md:overflow-x-auto">
        <table className="w-full border-collapse text-base max-md:block md:min-w-[640px]">
          <thead className="max-md:hidden">
            <tr className="bg-gray-200 text-left">
              <th className="px-5 py-2.5 font-semibold">{p.decisionColumns.decision}</th>
              <th className="px-3 py-2.5 font-semibold">{p.decisionColumns.decidedBy}</th>
              <th className="px-3 py-2.5 pr-5 font-semibold">{p.decisionColumns.backup}</th>
            </tr>
          </thead>
          <tbody className="max-md:block">
            {decisions.map(d => {
              const overridden =
                d.effectiveHolder && holderValue(d.effectiveHolder) !== holderValue(d.holder);
              return (
                <tr
                  key={d.key}
                  className="border-t border-border-light align-top max-md:flex max-md:flex-col max-md:gap-2 max-md:px-5 max-md:py-3"
                >
                  <td className="whitespace-nowrap px-5 py-3 max-md:p-0 max-md:font-medium">
                    {decisionLabel[d.key]}
                  </td>
                  <td className="px-3 py-2 max-md:p-0">
                    <span aria-hidden className="text-xs text-typography-700 md:hidden">
                      {p.decisionColumns.decidedBy}
                    </span>
                    <HolderSelect
                      id={`hub-decision-${d.key}`}
                      label={`${decisionLabel[d.key]}: ${p.decisionColumns.decidedBy}`}
                      decision={d}
                      value={holderValue(d.holder)}
                      people={pickable}
                      labelOf={labelOf}
                      disabled={readOnly || busy}
                      onChange={v => saveDecision(d, holderFromValue(v), currentInput(d.backup))}
                    />
                    {overridden && (
                      <div className="mt-1 text-xs text-typography-700">
                        {d.key === "assign_leader" && general.ownerAssignsLeaders
                          ? p.leaderSwitchOn(holderText(d.effectiveHolder))
                          : p.decidedNow(holderText(d.effectiveHolder))}
                      </div>
                    )}
                    {decidesNobody(d) && (
                      <div
                        className="mt-1 text-xs text-destructive-600"
                        role="note"
                        data-testid={`hub-decision-nobody-${d.key}`}
                      >
                        {p.noOneDecides}
                      </div>
                    )}
                  </td>
                  <td className="px-3 py-2 pr-5 max-md:p-0">
                    <span aria-hidden className="text-xs text-typography-700 md:hidden">
                      {p.decisionColumns.backup}
                    </span>
                    <HolderSelect
                      id={`hub-decision-backup-${d.key}`}
                      label={`${decisionLabel[d.key]}: ${p.decisionColumns.backup}`}
                      decision={d}
                      value={holderValue(d.backup)}
                      people={pickable}
                      labelOf={labelOf}
                      allowNone
                      disabled={readOnly || busy}
                      onChange={v =>
                        saveDecision(d, currentInput(d.holder), v ? holderFromValue(v) : null)
                      }
                    />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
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
    <button
      key={key ?? "all"}
      type="button"
      aria-pressed={filter === key}
      onClick={() => setFilter(key)}
      className={`shrink-0 px-3 py-1.5 text-sm ${
        filter === key
          ? "bg-gray-900 text-white"
          : "border border-border-medium bg-gray-50 text-typography-900 hover:bg-gray-100"
      }`}
    >
      {label} · {count}
    </button>
  );

  return (
    <section aria-label={p.expertiseTitle} className="border border-border-light bg-white">
      <div className="flex flex-wrap items-center gap-3 px-5 py-4">
        <div className="min-w-0 flex-auto">
          <h2 className="m-0 text-xl font-medium">{p.expertiseTitle}</h2>
          <p className="m-0 mt-1 text-base text-typography-700">{p.expertiseIntro}</p>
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
            <select
              value={filter ?? ""}
              onChange={e => setFilter(e.target.value || null)}
              className="min-w-0 flex-1 border border-solid border-border-medium bg-white px-3 text-typography-900"
            >
              <option value="">{`${p.all} · ${rows.length}`}</option>
              {active.map(tag => (
                <option key={tag.id} value={tag.id}>
                  {`${tag.name} · ${tag.people.length}`}
                </option>
              ))}
            </select>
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

/** Settings › People & decisions (design canvas board "SettingsPeople"). */
export const PeopleSettings: React.FC<{ settings: HubSettings; readOnly: boolean }> = ({
  settings,
  readOnly,
}) => {
  const { data: options = [], isError, refetch } = useGetHubPeopleOptionsQuery();
  return (
    <div className="flex flex-col gap-6" data-testid="hub-settings-people">
      {/* Without the people list, the pickers can only show who is already named (audit #25). */}
      {isError && <HubLoadFailed label={liveCopy.peopleFailed} onRetry={refetch} />}
      <DecisionsSection settings={settings} people={options} readOnly={readOnly} />
      <ExpertiseSection tags={settings.expertise} people={options} readOnly={readOnly} />
    </div>
  );
};
