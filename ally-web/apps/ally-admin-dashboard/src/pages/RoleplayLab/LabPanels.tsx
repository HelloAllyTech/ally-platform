import React, { useEffect, useRef } from "react";

import { Tag } from "@ally-ui-mono/ui-shared";
import { en } from "@constants";

import {
  humanize,
  reportView,
  type CaptionLine,
  type LabActivity,
  type ReportFocusSkill,
  type ReportView,
} from "./labProtocol";

const panel = "flex flex-col min-h-0 rounded-lg border border-border-light";
const panelTitle = "px-4 py-3 border-b border-border-light text-sm text-typography-900";
const panelBody = "flex-1 min-h-0 overflow-y-auto px-4 py-3";

/** The panels' frame, title and scrolling body, for a panel built elsewhere. */
export const LAB_PANEL = { frame: panel, title: panelTitle, body: panelBody };

/** Something went wrong, said plainly. */
export const ErrorNote: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <p
    role="alert"
    className="rounded-md border border-destructive-200 bg-destructive-50 px-3 py-2 text-sm text-destructive-700"
  >
    {children}
  </p>
);

/** Keeps a growing list scrolled to its newest line. */
export const useStickToBottom = (count: number) => {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (ref.current) ref.current.scrollTop = ref.current.scrollHeight;
  }, [count]);
  return ref;
};

/** light: on the page. dark: on the call screen's dark stage. */
export type LabTone = "light" | "dark";

const TONE: Record<LabTone, { meta: string; strong: string; body: string; you: string }> = {
  light: {
    meta: "text-typography-500",
    strong: "text-typography-700",
    body: "text-typography-900",
    you: "text-primary-600",
  },
  dark: {
    meta: "text-white/60",
    strong: "text-white/85",
    body: "text-white",
    you: "text-primary-200",
  },
};

/** The conversation's lines, oldest first. `youLabel` names the player's lines. */
export const ConversationList: React.FC<{
  lines: CaptionLine[];
  youLabel?: string;
  tone?: LabTone;
}> = ({ lines, youLabel, tone = "light" }) => {
  const t = en.roleplayLab;
  const c = TONE[tone];
  if (lines.length === 0) return <p className={`text-sm ${c.meta}`}>{t.conversationEmpty}</p>;
  return (
    <ol className="flex flex-col gap-3">
      {lines.map(line => (
        <li key={line.id} className="text-sm">
          <p className={`text-xs ${line.speaker === "you" ? c.you : c.meta}`}>
            {line.speaker === "you" ? (youLabel ?? t.you) : t.character}
          </p>
          <p className={c.body}>{line.text}</p>
        </li>
      ))}
    </ol>
  );
};

/** What each agent did, oldest first. */
export const ActivityList: React.FC<{ entries: LabActivity[]; tone?: LabTone }> = ({
  entries,
  tone = "light",
}) => {
  const t = en.roleplayLab;
  const c = TONE[tone];
  if (entries.length === 0) return <p className={`text-sm ${c.meta}`}>{t.activityEmpty}</p>;
  return (
    <ol className="flex flex-col gap-2">
      {entries.map(entry => (
        <li key={entry.seq} className="text-sm">
          <p className={`text-xs ${c.meta}`}>
            <span className={c.strong}>{humanize(entry.agent)}</span>
            {" · "}
            {humanize(entry.kind)}
            {" · "}
            {t.seconds(entry.t)}
          </p>
          <p className={c.body}>{entry.text}</p>
        </li>
      ))}
    </ol>
  );
};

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

const LEVEL_TAG: Record<number, "red" | "warm-gray" | "green"> = {
  1: "red",
  2: "warm-gray",
  3: "green",
  4: "green",
};

/** `quotes`: the counselor's own words for an item, shown under it. */
const ReportList: React.FC<{ title: string; items: string[]; quotes?: Record<string, string> }> = ({
  title,
  items,
  quotes = {},
}) =>
  items.length > 0 ? (
    <div>
      <h4 className="text-xs text-typography-500">{title}</h4>
      <ul className="flex flex-col gap-1 list-disc pl-4">
        {items.map(item => (
          <li key={item} className="text-sm text-typography-900">
            {item}
            {quotes[item] && (
              <span className="block text-typography-700">
                {en.roleplayLab.report.quote(quotes[item])}
              </span>
            )}
          </li>
        ))}
      </ul>
    </div>
  ) : null;

/**
 * One focus skill: its level, what was shown (with the counselor's words, when `quotes` has
 * them), the basic behaviours missing, each unhelpful moment.
 */
export const FocusSkillReport: React.FC<{
  skill: ReportFocusSkill;
  quotes?: Record<string, string>;
}> = ({ skill, quotes }) => {
  const t = en.roleplayLab.report;
  const levelName = skill.levelName || (skill.level ? t.levels[skill.level] : "");
  return (
    <section aria-label={skill.name || skill.skill} className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-sm text-typography-900">{skill.name || skill.skill}</h3>
        <span className="font-mono text-xs text-typography-500">{skill.skill}</span>
      </div>
      <div>
        {skill.level ? (
          <Tag type={LEVEL_TAG[skill.level]} size="sm" className="!m-0">
            {t.level(skill.level, levelName)}
          </Tag>
        ) : (
          <span className="text-xs text-typography-500">{t.noLevel}</span>
        )}
      </div>
      <ReportList title={t.shown} items={skill.shown} quotes={quotes} />
      <ReportList title={t.missing} items={skill.missing} />
      {skill.unhelpful.length > 0 && (
        <div>
          <h4 className="text-xs text-destructive-700">{t.unhelpful}</h4>
          <ul className="flex flex-col gap-2 list-disc pl-4">
            {skill.unhelpful.map((moment, index) => (
              <li key={`${moment.behaviour}-${index}`} className="text-sm text-typography-900">
                {moment.behaviour}
                {moment.quote && (
                  <span className="block text-typography-700">{t.quote(moment.quote)}</span>
                )}
                {moment.note && (
                  <span className="block text-xs text-typography-500">{moment.note}</span>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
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
