import React, { useEffect, useMemo, useState } from "react";

import { CarbonTabs, Tab, TabList, TabPanel, TabPanels } from "@ally-ui-mono/ui-shared";
import { useGetRoleplayLabRunQuery } from "@api";
import { Button } from "@components/design-system-v2/adapters/Button";
import { Tag } from "@components/design-system-v2/adapters/Controls";
import { en } from "@constants";

import { CommentableTranscript } from "./CommentableTranscript";
import { CopyRef } from "./CopyRef";
import { FeedbackForm } from "./FeedbackForm";
import { clockElapsedMs, formatElapsed } from "./labCall";
import {
  ActivityPanel,
  ConversationPanel,
  ErrorNote,
  FocusSkillReport,
  ReportFacts,
} from "./LabPanels";
import { LabPortrait } from "./LabPortrait";
import {
  coachNotes,
  quotesForBehaviours,
  reportView,
  type CaptionLine,
  type LabActivity,
} from "./labProtocol";
import { LineRatingControls, RunRatingsProvider } from "./LineRating";
import { LOG_POLL_MS, LOG_WAIT_MS } from "./RunReview";

import type { UseRoleplayLabSession } from "./useRoleplayLabSession";

type ResultsTab = "transcript" | "behind";
const TABS: ResultsTab[] = ["transcript", "behind"];

/**
 * Each focus skill's level with the counselor's own words as evidence, then the safety line.
 * From the saved run's report once it is there, else the last one the call sent.
 */
const SkillResults: React.FC<{
  report: Record<string, unknown> | null;
  activity: LabActivity[];
  waiting: boolean;
}> = ({ report, activity, waiting }) => {
  const t = en.roleplayLab;
  const view = useMemo(() => reportView(report, t.none), [report, t.none]);
  const quotes = useMemo(
    () =>
      quotesForBehaviours(
        activity,
        view.focus.flatMap(skill => skill.shown),
      ),
    [activity, view.focus],
  );
  return (
    <section aria-labelledby="lab-results-heading" className="flex flex-col gap-3">
      <h2 id="lab-results-heading" className="font-secondary text-lg text-typography-900">
        {t.results.heading}
      </h2>
      {view.focus.length === 0 && !view.safety ? (
        <p className="text-sm text-typography-500">
          {waiting && !report ? t.results.waiting : t.results.empty}
        </p>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {view.focus.map(skill => (
              <div key={skill.skill} className="rounded-lg border border-border-light p-4">
                <FocusSkillReport skill={skill} quotes={quotes} />
              </div>
            ))}
          </div>
          {view.safety && (
            <p className="text-sm text-typography-900">
              <span className="text-xs text-typography-500">{t.report.safety}: </span>
              {view.safety}
            </p>
          )}
        </>
      )}
    </section>
  );
};

/**
 * The call afterwards: the results, the conversation and what each agent did in tabs, then the
 * review. The worker sends the run's log as the call ends, so this looks for it every couple of
 * seconds for up to a minute, showing what the call itself showed until it arrives (or for good,
 * if it never does). Once saved, the conversation opens for comments and the coach's notes sit
 * at the turns they were given.
 */
export const SessionResults: React.FC<{
  runRef: string;
  captions: CaptionLine[];
  activity: LabActivity[];
  report: Record<string, unknown> | null;
}> = ({ runRef, captions, activity, report }) => {
  const t = en.roleplayLab;
  const [gaveUp, setGaveUp] = useState(false);
  const [saved, setSaved] = useState(false);
  const [tab, setTab] = useState<ResultsTab>("transcript");
  const { data: run } = useGetRoleplayLabRunQuery(runRef, {
    pollingInterval: saved || gaveUp ? 0 : LOG_POLL_MS,
  });
  const hasLog = run?.hasLog === true;
  useEffect(() => {
    if (hasLog) setSaved(true);
  }, [hasLog]);
  useEffect(() => {
    if (hasLog) return undefined;
    const timer = window.setTimeout(() => setGaveUp(true), LOG_WAIT_MS);
    return () => window.clearTimeout(timer);
  }, [hasLog]);

  const shownActivity = hasLog && run ? run.activity : activity;
  const shownReport = hasLog && run ? run.report : report;
  const notes = useMemo(() => coachNotes(shownActivity), [shownActivity]);
  const facts = reportView(shownReport, t.none).facts;

  return (
    <>
      <SkillResults report={shownReport} activity={shownActivity} waiting={!hasLog && !gaveUp} />
      <CarbonTabs
        selectedIndex={TABS.indexOf(tab)}
        onChange={({ selectedIndex }: { selectedIndex: number }) => setTab(TABS[selectedIndex])}
      >
        <TabList aria-label={t.results.tabsLabel}>
          {TABS.map(item => (
            <Tab key={item}>{t.results.tabs[item]}</Tab>
          ))}
        </TabList>
        <TabPanels>
          {TABS.map(item => (
            <TabPanel key={item} className="!px-0">
              {item === tab && item === "transcript" && (
                <div className="flex flex-col gap-2">
                  {hasLog && run ? (
                    <RunRatingsProvider runRef={run.ref} roleplayCode={run.roleplayCode}>
                      <CommentableTranscript
                        runRef={run.ref}
                        lines={run.transcript}
                        comments={run.comments ?? []}
                        coachNotes={notes}
                        youLabel={t.you}
                        className="max-h-[70dvh]"
                        lineExtra={line => <LineRatingControls line={line} />}
                      />
                    </RunRatingsProvider>
                  ) : (
                    <>
                      <p role="status" className="text-sm text-typography-500">
                        {gaveUp ? t.comments.notSaved : t.comments.waiting}
                      </p>
                      <ConversationPanel lines={captions} className="max-h-[70dvh]" />
                    </>
                  )}
                </div>
              )}
              {item === tab && item === "behind" && (
                <div className="flex flex-col gap-3">
                  <ReportFacts facts={facts} />
                  <ActivityPanel entries={shownActivity} className="max-h-[70dvh]" />
                </div>
              )}
            </TabPanel>
          ))}
        </TabPanels>
      </CarbonTabs>
      <FeedbackForm key={runRef} runRef={runRef} />
    </>
  );
};

/** When the call has ended: what happened, then Play again or back to the roleplays. */
export const ResultsScreen: React.FC<{
  lab: UseRoleplayLabSession;
  onPlayAgain: () => void;
  onBack: () => void;
}> = ({ lab, onPlayAgain, onBack }) => {
  const t = en.roleplayLab;
  const roleplay = lab.roleplay;
  if (!roleplay) return null;
  const length =
    lab.clock.liveSince !== null
      ? formatElapsed(clockElapsedMs(lab.clock, lab.clock.endedAt ?? Date.now()))
      : null;
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <LabPortrait roleplay={roleplay} size="sm" decorative />
          <h2 className="font-secondary text-lg text-typography-900">{roleplay.title}</h2>
          {lab.run ? (
            <CopyRef value={lab.run.ref} help={t.runHelp} />
          ) : (
            roleplay.code && <CopyRef value={roleplay.code} help={t.codeHelp(roleplay.code)} />
          )}
          <Tag type="gray" size="sm" className="!m-0">
            {t.status.ended}
          </Tag>
        </div>
        <div className="flex items-center gap-2">
          <Button kind="tertiary" size="md" onClick={onBack}>
            {t.back}
          </Button>
          <Button kind="primary" size="md" onClick={onPlayAgain}>
            {t.playAgain}
          </Button>
        </div>
      </div>
      {lab.error ? (
        <ErrorNote>{t.errors[lab.error]}</ErrorNote>
      ) : (
        <p className="text-sm text-typography-600">
          <span>{lab.endedByRoleplay ? t.endedByRoleplay : t.endedByYou}</span>
          {length && <span> · {t.results.length(length)}</span>}
        </p>
      )}
      {!lab.error &&
        (lab.run ? (
          <SessionResults
            key={lab.run.ref}
            runRef={lab.run.ref}
            captions={lab.captions}
            activity={lab.activity}
            report={lab.report}
          />
        ) : (
          <>
            <p className="text-sm text-typography-500">{t.feedbackNoRun}</p>
            <ConversationPanel lines={lab.captions} className="max-h-[70dvh]" />
          </>
        ))}
    </div>
  );
};
