import React from "react";

import {
  ActivityList,
  ConversationList,
  FocusSkillReport,
  useStickToBottom,
} from "@ally-ui-mono/ui-shared/lib/roleplay-lab-call";
import { en } from "@constants";

import { reportView, type CaptionLine, type LabActivity, type ReportView } from "./labProtocol";

// The call screen's pieces live in ui-shared (shared with the helpline); the Lab's own panels
// below are built from them.
export {
  ActivityList,
  ConversationList,
  ErrorNote,
  FocusSkillReport,
  useStickToBottom,
  type LabTone,
} from "@ally-ui-mono/ui-shared/lib/roleplay-lab-call";

const panel = "flex flex-col min-h-0 rounded-lg border border-border-light";
const panelTitle = "px-4 py-3 border-b border-border-light text-sm text-typography-900";
const panelBody = "flex-1 min-h-0 overflow-y-auto px-4 py-3";

/** The panels' frame, title and scrolling body, for a panel built elsewhere. */
export const LAB_PANEL = { frame: panel, title: panelTitle, body: panelBody };

/** `youLabel` names the player's lines: "You" live, "Player" when reading someone's run. */
export const ConversationPanel: React.FC<{
  lines: CaptionLine[];
  youLabel?: string;
  className?: string;
}> = ({ lines, youLabel, className = "" }) => {
  const t = en.roleplayLab;
  const bodyRef = useStickToBottom(lines.length);
  return (
    <section className={`${panel} ${className}`} aria-label={t.conversationTitle}>
      <h2 className={panelTitle}>{t.conversationTitle}</h2>
      <div ref={bodyRef} className={panelBody} aria-live="polite">
        <ConversationList lines={lines} youLabel={youLabel} />
      </div>
    </section>
  );
};

export const ActivityPanel: React.FC<{ entries: LabActivity[]; className?: string }> = ({
  entries,
  className = "",
}) => {
  const t = en.roleplayLab;
  const bodyRef = useStickToBottom(entries.length);
  return (
    <section className={`${panel} ${className}`} aria-label={t.activityTitle}>
      <h2 className={panelTitle}>{t.activityTitle}</h2>
      <div ref={bodyRef} className={panelBody}>
        <ActivityList entries={entries} />
      </div>
    </section>
  );
};

/** A report's other keys (how far the character got, turns…), as labelled facts. */
export const ReportFacts: React.FC<{ facts: ReportView["facts"] }> = ({ facts }) =>
  facts.length > 0 ? (
    <dl className="grid grid-cols-[max-content_1fr] gap-x-4 gap-y-1 text-sm">
      {facts.map(fact => (
        <React.Fragment key={fact.key}>
          <dt className="text-typography-500">{fact.label}</dt>
          <dd className="text-typography-900">{fact.value}</dd>
        </React.Fragment>
      ))}
    </dl>
  ) : null;

/** The skills report. `quotes`: the counselor's words for each helpful behaviour shown. */
export const ReportPanel: React.FC<{
  report: Record<string, unknown> | null;
  quotes?: Record<string, string>;
}> = ({ report, quotes }) => {
  const t = en.roleplayLab;
  const view = reportView(report, t.none);
  const empty =
    !view.focus.length &&
    !view.safety &&
    !view.facts.length &&
    !view.strengths.length &&
    !view.watch.length;
  return (
    <section className={panel} aria-label={t.reportTitle}>
      <h2 className={panelTitle}>{t.reportTitle}</h2>
      <div className={panelBody}>
        {empty ? (
          <p className="text-sm text-typography-500">{t.reportEmpty}</p>
        ) : (
          <div className="flex flex-col gap-4">
            {view.focus.map(skill => (
              <FocusSkillReport key={skill.skill} skill={skill} quotes={quotes} />
            ))}
            {view.safety && (
              <p className="text-sm text-typography-900">
                <span className="text-xs text-typography-500">{t.report.safety}: </span>
                {view.safety}
              </p>
            )}
            {view.strengths.length > 0 && (
              <div>
                <h3 className="text-xs text-green-700 pb-1">{t.strengths}</h3>
                <ul className="flex flex-col gap-1 list-disc pl-4">
                  {view.strengths.map(item => (
                    <li key={item} className="text-sm text-typography-900">
                      {item}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {view.watch.length > 0 && (
              <div>
                <h3 className="text-xs text-amber-700 pb-1">{t.watch}</h3>
                <ul className="flex flex-col gap-1 list-disc pl-4">
                  {view.watch.map(item => (
                    <li key={item} className="text-sm text-typography-900">
                      {item}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <ReportFacts facts={view.facts} />
          </div>
        )}
      </div>
    </section>
  );
};
