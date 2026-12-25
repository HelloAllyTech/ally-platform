import React, { useState } from "react";

import { RadioGroup } from "@ally-ui-mono/design-system";
import type { DecisionRules } from "@api/productHubDecisionRules";

import { decisionRulesCopy, peopleCopy } from "../copy";
import { Button } from "../HubButton";
import { TextArea, TextInput } from "../HubControls";
import { andList } from "./people.rules";
import { AddPicker } from "./PeopleParts";
import { Tick } from "./SettingsParts";
import { SidePanel } from "./SidePanel";

import type { CheckRow, Who } from "./opportunity.rules";
import type { AskNames } from "./OpportunitySettings";

const p = decisionRulesCopy.panel;
const k = decisionRulesCopy.checks;

const NEW: CheckRow = {
  id: "",
  label: "",
  check: "",
  required: true,
  manual: true,
  agent: true,
  who: "agent",
  askRoleId: null,
  askUserId: null,
  topic: null,
};

const Group: React.FC<{ legend: string; children: React.ReactNode }> = ({ legend, children }) => (
  <fieldset className="m-0 flex min-w-0 flex-col gap-3 border-0 p-0">
    <legend className="p-0 pb-3 text-base font-semibold">{legend}</legend>
    {children}
  </fieldset>
);

/** One check: what must be true, which opportunities it applies to and who answers it. */
export const CheckPanel: React.FC<{
  /** Absent: a new one. */
  row?: CheckRow;
  names: AskNames;
  topics: NonNullable<DecisionRules["topics"]>;
  newTopic: string | null;
  onClose: () => void;
  onDone: (row: CheckRow) => void;
  onRemove: () => void;
}> = ({ row, names, topics, newTopic, onClose, onDone, onRemove }) => {
  const start = row ?? { ...NEW, topic: newTopic };
  const [now, setNow] = useState(start);
  const set = (patch: Partial<CheckRow>) => setNow(was => ({ ...was, ...patch }));
  const dirty = JSON.stringify(now) !== JSON.stringify(start);
  // An agent opportunity has no idea owner to ask.
  const who: Who = now.who === "owner" && !now.manual ? "agent" : now.who;

  const topic = topics.find(t => t.id === now.topic);
  const answerers = topic?.answers.length ? andList(topic.answers) : null;
  const worksItOut =
    !now.agent || !topic || !answerers
      ? p.asksNobody
      : now.manual
        ? p.asksBoth(topic.name, answerers)
        : p.asks(topic.name, answerers);
  const picked = now.askRoleId || now.askUserId != null;
  const problem =
    !now.manual && !now.agent ? p.nowhere : who === "someone" && !picked ? p.nobody : null;
  const incomplete = !now.label.trim() || !now.check.trim();

  return (
    <SidePanel
      wide
      title={row ? p.edit : p.add}
      held={dirty}
      onClose={onClose}
      footer={
        <>
          <Button
            kind="primary"
            size="md"
            disabled={incomplete || !!problem}
            onClick={() =>
              onDone({ ...now, who, label: now.label.trim(), check: now.check.trim() })
            }
          >
            {p.done}
          </Button>
          <Button kind="tertiary" size="md" onClick={onClose}>
            {p.cancel}
          </Button>
          <span className="flex-1" />
          {row && (
            <Button kind="danger--ghost" size="md" onClick={onRemove}>
              {p.remove}
            </Button>
          )}
        </>
      }
    >
      <TextInput
        id="hub-check-label"
        labelText={p.label}
        value={now.label}
        maxLength={200}
        onChange={(e: React.ChangeEvent<HTMLInputElement>) => set({ label: e.target.value })}
      />
      <TextArea
        id="hub-check-what"
        labelText={p.what}
        value={now.check}
        rows={5}
        maxLength={2000}
        onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => set({ check: e.target.value })}
      />
      <Group legend={p.appliesTo}>
        <Tick
          id="hub-check-manual"
          label={k.manual}
          note={p.manualAbout}
          checked={now.manual}
          onChange={manual => set({ manual })}
        />
        <Tick
          id="hub-check-agent"
          label={k.agent}
          note={p.agentAbout}
          checked={now.agent}
          onChange={agent => set({ agent })}
        />
      </Group>
      <Group legend={p.who}>
        <RadioGroup
          label={p.who}
          value={who}
          onValueChange={v => set({ who: v as Who })}
          options={[
            { value: "agent", label: p.worksItOut, description: worksItOut },
            ...(now.manual
              ? [
                  {
                    value: "owner",
                    label: p.owner,
                    description: now.agent ? p.ownerBoth : p.ownerAbout,
                  },
                ]
              : []),
            {
              value: "someone",
              label: p.someone,
              description: !now.agent
                ? p.someoneAbout
                : now.manual
                  ? p.someoneBoth
                  : p.someoneAgent,
            },
          ]}
        />
        {who === "someone" &&
          (picked ? (
            <div className="flex items-center gap-3 pl-8 text-base">
              <span className="min-w-0 truncate">{names.whoName({ ...now, who })}</span>
              <Button
                kind="ghost"
                size="sm"
                onClick={() => set({ askRoleId: null, askUserId: null })}
              >
                {p.change}
              </Button>
            </div>
          ) : (
            <div className="pl-8">
              <AddPicker
                id="hub-check-ask"
                label={p.pick}
                groups={[
                  {
                    title: peopleCopy.job.groups.roles,
                    options: names.roles
                      .filter(r => r.people > 0)
                      .map(r => ({ key: `role:${r.id}`, name: r.name })),
                  },
                  {
                    title: peopleCopy.job.groups.people,
                    options: names.people.map(x => ({
                      key: `person:${x.userId}`,
                      name: names.person(x.userId),
                    })),
                  },
                ]}
                onPick={key => {
                  const id = key.slice(key.indexOf(":") + 1);
                  set(
                    key.startsWith("role:")
                      ? { askRoleId: id, askUserId: null }
                      : { askRoleId: null, askUserId: Number(id) },
                  );
                }}
              />
            </div>
          ))}
      </Group>
      <Tick
        id="hub-check-required"
        label={p.required}
        note={p.requiredAbout}
        checked={now.required}
        onChange={required => set({ required })}
      />
      {problem && (
        <p role="alert" className="m-0 text-sm text-destructive-600">
          {problem}
        </p>
      )}
    </SidePanel>
  );
};
