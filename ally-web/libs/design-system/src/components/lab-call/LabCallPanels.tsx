import React, { useEffect, useRef } from "react";

import {
  humanize,
  type CaptionLine,
  type LabActivity,
  type ReportFocusSkill,
} from "@ally-ui-mono/shared/lab-call/labProtocol";
import { LAB_CALL_STRINGS } from "@ally-ui-mono/shared/lab-call/strings";

import { Tag, type TagTone } from "../Tag";

/** Something went wrong, said plainly. */
export const ErrorNote: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <p
    role="alert"
    className="ds-type-body-compact rounded-ds-control border border-ds-danger bg-ds-danger-bg px-ds-3 py-ds-2 text-ds-danger"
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

/** The conversation's lines, oldest first. `youLabel` names the player's lines. */
export const ConversationList: React.FC<{
  lines: CaptionLine[];
  youLabel?: string;
}> = ({ lines, youLabel }) => {
  const t = LAB_CALL_STRINGS;
  if (lines.length === 0)
    return <p className="ds-type-body-compact text-ds-muted">{t.conversationEmpty}</p>;
  return (
    <ol className="flex flex-col gap-3">
      {lines.map(line => (
        <li key={line.id} className="ds-type-body-compact">
          <p
            className={`ds-type-caption ${line.speaker === "you" ? "text-ds-accent-text" : "text-ds-muted"}`}
          >
            {line.speaker === "you" ? (youLabel ?? t.you) : t.character}
          </p>
          <p className="text-ds-ink">{line.text}</p>
        </li>
      ))}
    </ol>
  );
};

/** What each agent did, oldest first. */
export const ActivityList: React.FC<{ entries: LabActivity[] }> = ({ entries }) => {
  const t = LAB_CALL_STRINGS;
  if (entries.length === 0)
    return <p className="ds-type-body-compact text-ds-muted">{t.activityEmpty}</p>;
  return (
    <ol className="flex flex-col gap-2">
      {entries.map(entry => (
        <li key={entry.seq} className="ds-type-body-compact">
          <p className="ds-type-caption text-ds-muted">
            <span className="text-ds-ink-2">{humanize(entry.agent)}</span>
            {" · "}
            {humanize(entry.kind)}
            {" · "}
            {t.seconds(entry.t)}
          </p>
          <p className="text-ds-ink">{entry.text}</p>
        </li>
      ))}
    </ol>
  );
};

const LEVEL_TAG: Record<number, TagTone> = {
  1: "danger",
  2: "neutral",
  3: "success",
  4: "success",
};

/** `quotes`: the counselor's own words for an item, shown under it. */
const ReportList: React.FC<{ title: string; items: string[]; quotes?: Record<string, string> }> = ({
  title,
  items,
  quotes = {},
}) =>
  items.length > 0 ? (
    <div>
      <h4 className="ds-type-caption text-ds-muted">{title}</h4>
      <ul className="flex flex-col gap-1 list-disc pl-4">
        {items.map(item => (
          <li key={item} className="ds-type-body-compact text-ds-ink">
            {item}
            {quotes[item] && (
              <span className="block text-ds-ink-2">
                {LAB_CALL_STRINGS.report.quote(quotes[item])}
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
  const t = LAB_CALL_STRINGS.report;
  const levelName = skill.levelName || (skill.level ? t.levels[skill.level] : "");
  return (
    <section aria-label={skill.name || skill.skill} className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="ds-type-label text-ds-ink">{skill.name || skill.skill}</h3>
        <span className="ds-type-code text-ds-muted">{skill.skill}</span>
      </div>
      <div>
        {skill.level ? (
          <Tag tone={LEVEL_TAG[skill.level]}>{t.level(skill.level, levelName)}</Tag>
        ) : (
          <span className="ds-type-caption text-ds-muted">{t.noLevel}</span>
        )}
      </div>
      <ReportList title={t.shown} items={skill.shown} quotes={quotes} />
      <ReportList title={t.missing} items={skill.missing} />
      {skill.unhelpful.length > 0 && (
        <div>
          <h4 className="ds-type-caption text-ds-danger">{t.unhelpful}</h4>
          <ul className="flex flex-col gap-2 list-disc pl-4">
            {skill.unhelpful.map((moment, index) => (
              <li key={`${moment.behaviour}-${index}`} className="ds-type-body-compact text-ds-ink">
                {moment.behaviour}
                {moment.quote && (
                  <span className="block text-ds-ink-2">{t.quote(moment.quote)}</span>
                )}
                {moment.note && (
                  <span className="ds-type-caption block text-ds-muted">{moment.note}</span>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
};
