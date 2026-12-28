import React from "react";

import { CheckCircle, DoubleArrowRight, Refresh, Timer, User, WarningAlt } from "@icons";

import { Button, RowButton } from "@ally-ui-mono/design-system";
import { en } from "@constants";
import { BuilderNowSession, BuilderUpNext, BuilderUpNextItem, BuilderWaitingOn } from "@types";

import {
  WAIT_EMPHASIS_MS,
  formatWait,
  groupSessions,
  needsLabel,
  sessionCode,
  waitedMs,
} from "./roomFormat";
import { displayCode } from "../../../constants/ideaCode";

const strings = en.builder.room;
const kindLabels = en.builder.decisions.kinds;

const GROUP_ICON: Record<BuilderWaitingOn, React.ReactNode> = {
  you: <User className="h-4 w-4" aria-hidden />,
  stuck: <WarningAlt className="h-4 w-4" aria-hidden />,
  builder: <Refresh className="h-4 w-4 motion-safe:animate-spin" aria-hidden />,
  review: <CheckCircle className="h-4 w-4" aria-hidden />,
};

interface InProgressListProps {
  sessions: BuilderNowSession[];
  now: number;
  /** The session whose card or panel is in front. */
  selectedId: string | null;
  /** Sessions with a decision that arrived since the page loaded. */
  freshSessions: Set<string>;
  upNext: BuilderUpNext | undefined;
  inProgress: number;
  limit: number;
  starting: boolean;
  onOpen: (sessionId: string) => void;
  onStart: (item: BuilderUpNextItem) => void;
  onPutBack: () => void;
  onSeeAll: () => void;
}

/**
 * Every session in progress, grouped by what it waits on — Needs you, Stuck,
 * Working, In review — and Up next at the foot. Quiet by default: only Stuck
 * is red, only a long wait is emphasised, and Working rows show progress, not
 * a clock. Status is always an icon and a word, never colour alone.
 */
export const InProgressList: React.FC<InProgressListProps> = ({
  sessions,
  now,
  selectedId,
  freshSessions,
  upNext,
  inProgress,
  limit,
  starting,
  onOpen,
  onStart,
  onPutBack,
  onSeeAll,
}) => {
  const groups = groupSessions(sessions, now);
  const top = upNext?.items[0];
  const full = inProgress >= limit;

  return (
    <nav aria-label={strings.groups.you} className="flex flex-col pb-4">
      {groups.map(({ group, sessions: members }) => (
        <section key={group} aria-label={strings.groups[group]}>
          <h3
            className={[
              "flex items-center gap-2 px-4 pb-1.5 pt-3.5 text-xs font-semibold tracking-wide",
              group === "stuck" ? "text-red-700" : "text-typography-600",
            ].join(" ")}
          >
            {GROUP_ICON[group]}
            <span>{strings.groups[group]}</span>
            <span className="font-normal text-typography-500">{members.length}</span>
          </h3>
          <ul>
            {members.map(session => {
              const waited = waitedMs(session.waitingSince, now);
              const hot = group === "you" && waited > WAIT_EMPHASIS_MS;
              return (
                <li key={session.id}>
                  <div
                    className={[
                      "relative border-l-[3px]",
                      selectedId === session.id
                        ? "border-ds-ink bg-ds-sunken"
                        : "border-transparent",
                    ].join(" ")}
                  >
                    {freshSessions.has(session.id) && (
                      <span
                        className="pointer-events-none absolute left-5 top-3.5 h-2 w-2 rounded-full bg-ds-ink"
                        aria-label="New decision"
                      />
                    )}
                    <RowButton
                      data-row={session.id}
                      onClick={() => onOpen(session.id)}
                      aria-current={selectedId === session.id ? "true" : undefined}
                    >
                      <span className="block min-w-0 flex-1 pl-7">
                        <span className="block truncate text-sm">
                          <span className="mr-1.5 font-mono text-xs text-ds-muted">
                            {sessionCode(session)}
                          </span>
                          {session.title}
                        </span>
                        <span
                          className={[
                            "mt-0.5 flex items-center gap-1.5 text-xs",
                            group === "stuck" ? "text-red-700" : "text-ds-muted",
                          ].join(" ")}
                        >
                          <span className="min-w-0 truncate">
                            {group === "you"
                              ? needsLabel(session.pendingKinds, kindLabels)
                              : session.nowLine}
                          </span>
                          {group === "you" && (
                            <span
                              className={[
                                "ml-auto inline-flex shrink-0 items-center gap-1 tabular-nums",
                                hot ? "font-semibold text-amber-700" : "",
                              ].join(" ")}
                            >
                              {hot && <Timer className="h-3 w-3" aria-hidden />}
                              {formatWait(waited)}
                            </span>
                          )}
                        </span>
                      </span>
                    </RowButton>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      ))}

      <section
        className="mx-4 mt-4 border-t border-border-light pt-3.5"
        aria-label={strings.groups.upNext}
      >
        <h3 className="flex items-center gap-2 pb-2 text-xs font-semibold tracking-wide text-typography-600">
          <DoubleArrowRight className="h-4 w-4" aria-hidden />
          <span>{strings.groups.upNext}</span>
          {upNext && !upNext.fromRoadmap && (
            <span className="font-normal text-typography-500">
              {strings.upNext.prioritised(upNext.items.length)}
            </span>
          )}
        </h3>
        {top ? (
          <>
            <p className="text-sm font-medium">
              <span className="mr-1.5 font-mono text-xs text-typography-500">
                {displayCode(top.code)}
              </span>
              {top.title}
            </p>
            <p className="mt-0.5 text-xs text-typography-500">
              {strings.upNext.meta(
                top.voterCount,
                top.effort,
                strings.upNext.goals(top.goalsHelped, top.goalsAssessed),
              )}
            </p>
            <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-2">
              {full ? (
                <Button variant="secondary" size="sm" onClick={onPutBack}>
                  {strings.upNext.putOneBack(top.code)}
                </Button>
              ) : (
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={starting}
                  onClick={() => onStart(top)}
                >
                  {strings.upNext.start}
                </Button>
              )}
              <span className="text-xs tabular-nums text-typography-500">
                {strings.upNext.limit(inProgress, limit)}
              </span>
              <Button variant="link" size="sm" onClick={onSeeAll}>
                {strings.upNext.seeAll}
              </Button>
            </div>
          </>
        ) : (
          <p className="text-xs text-typography-500">
            {upNext?.fromRoadmap ? strings.upNext.fromRoadmap : strings.upNext.empty}
          </p>
        )}
      </section>
    </nav>
  );
};
