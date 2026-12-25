import React, { useState } from "react";

import {
  type HubPersonRef,
  type HubSettingsEdit,
  useGetHubSettingsAuditQuery,
} from "@api/productHub";
import {
  type DecisionRules,
  type DecisionVersion,
  useGetDecisionRulesVersionsQuery,
  useLazyGetDecisionRulesVersionQuery,
} from "@api/productHubDecisionRules";

import { decisionRulesCopy, hubAgentCopy, settingsBarCopy, shortDate } from "../copy";
import { Button } from "../HubButton";
import { InlineLoading } from "../HubControls";
import { agentChanges, type AgentValues } from "./agent.rules";
import { SidePanel } from "./SidePanel";

const h = decisionRulesCopy.history;
const q = decisionRulesCopy.questions;
const a = hubAgentCopy.settings.history;

const ROW =
  "flex items-start justify-between gap-3 border-0 border-b border-solid border-border-light py-3";

const Failed: React.FC<{ text: string }> = ({ text }) => (
  <p role="alert" className="m-0 text-sm text-destructive-600">
    {text}
  </p>
);

const who = (actor: HubPersonRef | null, at: string) =>
  a.by(actor?.name ?? a.someone, shortDate(at) ?? "");

/** "Questions for each opportunity, at most: 5 to 3": saved with the page, outside its versions. */
const questionLines = (edit: HubSettingsEdit): string[] =>
  (["questionsMin", "questionsMax"] as const).flatMap(k => {
    const was = edit.detail?.before?.[k];
    const now = edit.detail?.after?.[k];
    return now === undefined || was === now
      ? []
      : [
          settingsBarCopy.changed(
            k === "questionsMin" ? q.leastName : q.mostName,
            String(was ?? "–"),
            String(now),
          ),
        ];
  });

/** Opportunities' History: every version, which can be put back, and changes to the questions. */
export const VersionsPanel: React.FC<{
  current: number;
  onClose: () => void;
  onRestore: (v: DecisionRules) => void;
}> = ({ current, onClose, onRestore }) => {
  const { data, isError } = useGetDecisionRulesVersionsQuery();
  const { data: edits } = useGetHubSettingsAuditQuery("opportunities");
  const [load, loading] = useLazyGetDecisionRulesVersionQuery();
  const [failed, setFailed] = useState(false);
  const restore = async (version: number) => {
    setFailed(false);
    const out = await load(version);
    if (out.data) onRestore(out.data);
    else setFailed(true);
  };
  const rows: ({ at: string } & ({ version: DecisionVersion } | { edit: HubSettingsEdit }))[] = [
    ...(data ?? []).map(version => ({ at: version.savedAt, version })),
    ...(data ? (edits ?? []) : [])
      .filter(e => questionLines(e).length)
      .map(edit => ({ at: edit.at, edit })),
  ].sort((x, y) => (x.at < y.at ? 1 : -1));
  const savedBy = (v: DecisionVersion) =>
    v.savedBy ? who(v.savedBy, v.savedAt) : v.version === 1 ? h.firstVersion : h.setUp;
  return (
    <SidePanel title={settingsBarCopy.history} onClose={onClose}>
      {isError && !data ? (
        <Failed text={h.loadFailed} />
      ) : (
        !data && <InlineLoading description={decisionRulesCopy.loading} />
      )}
      <ul className="m-0 flex list-none flex-col p-0">
        {rows.map(row =>
          "edit" in row ? (
            <li key={row.edit.id} className={ROW}>
              <div className="flex min-w-0 flex-col">
                {questionLines(row.edit).map(line => (
                  <span key={line}>{line}</span>
                ))}
                <span className="text-sm text-typography-700">
                  {who(row.edit.actor, row.edit.at)}
                </span>
              </div>
            </li>
          ) : (
            <li key={row.version.version} className={ROW}>
              <div className="flex min-w-0 flex-col">
                <strong className="font-semibold">{h.version(row.version.version)}</strong>
                <span className="text-sm text-typography-700">{savedBy(row.version)}</span>
              </div>
              {row.version.version === current ? (
                <span className="text-sm font-semibold text-success-600">{h.inUse}</span>
              ) : (
                <Button
                  kind="tertiary"
                  size="sm"
                  disabled={loading.isFetching}
                  onClick={() => void restore(row.version.version)}
                >
                  {h.restore}
                </Button>
              )}
            </li>
          ),
        )}
      </ul>
      {failed && <Failed text={h.failed} />}
      {(data?.length ?? 0) > 1 && (
        <p className="m-0 text-sm text-typography-700">{h.restoreNote}</p>
      )}
    </SidePanel>
  );
};

/** The Agent tab's History: who changed what, newest first. */
export const AgentHistoryPanel: React.FC<{
  modelLabel: (model: string) => string;
  onClose: () => void;
}> = ({ modelLabel, onClose }) => {
  const { data, isError } = useGetHubSettingsAuditQuery("agent");
  const rows = (data ?? []).flatMap(edit => {
    const lines = agentChanges(
      (edit.detail?.before ?? {}) as AgentValues,
      (edit.detail?.after ?? {}) as AgentValues,
      modelLabel,
    ).map(x => settingsBarCopy.changed(x.name, x.was, x.now));
    const lesson = edit.detail?.before?.lesson;
    if (typeof lesson === "string") lines.push(a.lessonRemoved(lesson));
    const back = edit.detail?.after?.lessonBack;
    if (typeof back === "string") lines.push(a.lessonBack(back));
    return lines.length ? [{ edit, lines }] : [];
  });
  return (
    <SidePanel title={settingsBarCopy.history} onClose={onClose}>
      {!data && !isError && <InlineLoading description="" />}
      {isError && !data && <Failed text={a.loadFailed} />}
      {data && !rows.length && <p className="m-0 text-base">{a.none}</p>}
      <ul className="m-0 flex list-none flex-col p-0">
        {rows.map(({ edit, lines }) => (
          <li key={edit.id} className={ROW}>
            <div className="flex min-w-0 flex-col gap-1">
              {lines.map(line => (
                <span key={line}>{line}</span>
              ))}
              <span className="text-sm text-typography-700">{who(edit.actor, edit.at)}</span>
            </div>
          </li>
        ))}
      </ul>
    </SidePanel>
  );
};
