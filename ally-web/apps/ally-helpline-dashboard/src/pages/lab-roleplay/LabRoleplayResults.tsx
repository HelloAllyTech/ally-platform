import React, { useEffect, useState } from "react";

import { useTranslation } from "react-i18next";
import { useNavigate, useParams } from "react-router-dom";

import { Button } from "@ally-ui-mono/design-system";
import {
  ErrorNote,
  FocusSkillReport,
  formatElapsed,
  LAB_CALL_STRINGS,
} from "@ally-ui-mono/ui-shared/lib/roleplay-lab-call";
import { useGetLabRoleplayResultQuery } from "@api";
import { ROUTES } from "@constants";
import { useContinueTrack } from "@hooks";
import { ActiveTrackContext } from "@types";
import { readTrackContext } from "@utils";

import {
  conversationWithNotes,
  LAB_RESULT_POLL_MS,
  LAB_RESULT_WAIT_MS,
  LAB_ROLEPLAY_TEXT,
  labContainerOf,
  labRoleplayRoute,
} from "./labRoleplay";
import { LabRoleplayDebrief } from "./LabRoleplayDebrief";

/**
 * A counselor's Lab roleplay results: the score (the average focus-skill level × 25; capped at
 * 49, with why, when the safety step was missed), each focus skill's level with their own words
 * as evidence, the safety line, then the debrief (unless the roleplay's debrief is off), and the
 * conversation with the coach's notes. Never the character's inner state: the server sends none
 * of it.
 */
export const LabRoleplayResults: React.FC = () => {
  const navigate = useNavigate();
  const { sessionId = "" } = useParams<{ sessionId: string }>();
  const [waitedOut, setWaitedOut] = useState(false);
  const { data, isError, refetch } = useGetLabRoleplayResultQuery(sessionId, {
    skip: !sessionId,
    pollingInterval: waitedOut ? 0 : LAB_RESULT_POLL_MS,
    skipPollingIfUnfocused: true,
  });
  const pending = !data || data.status === "pending";

  // Ask for a while (the worker sends the call's log once the room closes), then stop asking.
  useEffect(() => {
    if (!pending) return undefined;
    const timer = setTimeout(() => setWaitedOut(true), LAB_RESULT_WAIT_MS);
    return () => clearTimeout(timer);
  }, [pending]);

  const t = LAB_ROLEPLAY_TEXT;
  const { t: translate } = useTranslation();
  // Played as a course item: the way on is the course (its next item, or Ally's journey), as
  // after a Simulation. The context is the one the course player stashed before launching it.
  const [trackContext] = useState<ActiveTrackContext | null>(() => readTrackContext());
  const inCourse = !!trackContext && !!data?.trackItemProgressId;
  const continueTrack = useContinueTrack(inCourse ? trackContext : null);
  const back = () => (inCourse ? void continueTrack() : navigate(ROUTES.LEARN));
  const backLabel = inCourse ? t.continueCourse : t.back;
  // Again, as the same course, case or pathway item, so the new call counts for it too.
  const playAgain = () => data && navigate(labRoleplayRoute(data.scenarioId, labContainerOf(data)));

  if (isError || (pending && waitedOut)) {
    return (
      <main className="mx-auto flex max-w-3xl flex-col gap-4 p-6 font-primary">
        <p className="text-typography-700">{t.stillPreparing}</p>
        <div className="flex gap-2">
          <Button
            variant="primary"
            size="md"
            onClick={() => {
              setWaitedOut(false);
              void refetch();
            }}
          >
            {t.refresh}
          </Button>
          <Button variant="secondary" size="md" onClick={back}>
            {backLabel}
          </Button>
        </div>
      </main>
    );
  }
  if (pending) {
    return (
      <main className="mx-auto flex max-w-3xl flex-col gap-4 p-6 font-primary">
        <p role="status" className="text-typography-700">
          {t.preparing}
        </p>
      </main>
    );
  }
  if (data.status === "abandoned") {
    return (
      <main className="mx-auto flex max-w-3xl flex-col gap-4 p-6 font-primary">
        <p className="text-typography-700">{t.notJoined}</p>
        <div className="flex gap-2">
          <Button variant="primary" size="md" onClick={playAgain}>
            {t.playAgain}
          </Button>
          <Button variant="secondary" size="md" onClick={back}>
            {backLabel}
          </Button>
        </div>
      </main>
    );
  }

  // A course assessment whose trainer withheld results: confirm the submission and move on,
  // exactly as the summary does after a Simulation. No score, levels or debrief.
  if (data.resultsHidden) {
    return (
      <main
        className="mx-auto flex min-h-[60vh] max-w-3xl flex-col items-center justify-center gap-4 p-6 text-center font-primary"
        data-testid="lab-results-submitted"
      >
        <h1 className="font-secondary text-2xl text-typography-900 sm:text-4xl">
          {translate("postSim.assessmentSubmitted.title")}
        </h1>
        <p className="max-w-md text-sm text-typography-700">
          {translate("postSim.assessmentSubmitted.body")}
        </p>
        <Button variant="primary" size="md" onClick={back}>
          {translate("common.continue")}
        </Button>
      </main>
    );
  }

  const conversation = conversationWithNotes(data.transcript, data.coachNotes);
  return (
    <main className="mx-auto flex w-full max-w-4xl flex-col gap-6 p-4 font-primary sm:p-6">
      <header className="flex flex-col gap-1">
        <h1 className="font-secondary text-2xl text-typography-900">{t.resultsTitle}</h1>
        <p className="text-typography-700">{data.title}</p>
        {data.durationS != null && (
          <p className="text-xs text-typography-500">
            {t.length(formatElapsed(data.durationS * 1000))}
          </p>
        )}
      </header>

      <section aria-label={t.score} className="flex flex-col gap-2">
        <h2 className="text-sm text-typography-500">{t.score}</h2>
        <p
          className={`font-secondary text-5xl ${data.capped ? "text-destructive-700" : "text-typography-900"}`}
        >
          {data.score == null ? "—" : Math.round(data.score)}
          <span className="ml-2 text-base text-typography-500">{t.outOf}</span>
        </p>
        {data.capReason && <ErrorNote>{data.capReason}</ErrorNote>}
      </section>

      <section aria-label={t.safety} className="flex flex-col gap-1">
        <h2 className="text-sm text-typography-500">{t.safety}</h2>
        <p className={data.safety.asked ? "text-typography-900" : "text-destructive-700"}>
          {data.safety.line ?? t.safetyMissing}
        </p>
      </section>

      {data.skills.length > 0 && (
        <section aria-label={t.levels} className="flex flex-col gap-4">
          <h2 className="text-sm text-typography-500">{t.levels}</h2>
          {data.skills.map(skill => (
            <FocusSkillReport
              key={skill.skill}
              skill={{
                ...skill,
                unhelpful: skill.unhelpful.map(moment => ({
                  behaviour: moment.behaviour,
                  quote: moment.quote ?? "",
                  note: moment.note ?? "",
                })),
              }}
            />
          ))}
        </section>
      )}

      {/* The debrief comes after the score and the levels, and fills in when it is ready. */}
      {data.debrief !== false && <LabRoleplayDebrief sessionId={sessionId} />}

      {conversation.length > 0 && (
        <section aria-label={t.transcript} className="flex flex-col gap-3">
          <h2 className="text-sm text-typography-500">{t.transcript}</h2>
          <ol className="flex flex-col gap-3">
            {conversation.map(item =>
              item.kind === "line" ? (
                <li key={`line-${item.line.seq}`} className="text-sm">
                  <p
                    className={`text-xs ${item.line.speaker === "you" ? "text-primary-600" : "text-typography-500"}`}
                  >
                    {item.line.speaker === "you"
                      ? LAB_CALL_STRINGS.you
                      : LAB_CALL_STRINGS.character}
                  </p>
                  <p className="text-typography-900">{item.line.text}</p>
                </li>
              ) : (
                <li
                  key={`note-${item.note.t}-${item.note.text}`}
                  className="rounded-md bg-primary-50 px-3 py-2 text-sm text-typography-900"
                >
                  <span className="text-xs text-primary-700">{t.coachNote}: </span>
                  {item.note.text}
                </li>
              ),
            )}
          </ol>
        </section>
      )}

      <div className="flex flex-wrap gap-2">
        {/* In a course, going on is the main way forward; on its own, playing again is. */}
        <Button variant={inCourse ? "secondary" : "primary"} size="md" onClick={playAgain}>
          {t.playAgain}
        </Button>
        <Button variant={inCourse ? "primary" : "secondary"} size="md" onClick={back}>
          {backLabel}
        </Button>
      </div>
    </main>
  );
};
