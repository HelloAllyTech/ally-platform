import React, { useState } from "react";

import { Link } from "react-router-dom";

import { InlineLoading } from "@ally-ui-mono/ui-shared";
import type { HubCaptureResult, HubIdea } from "@api/productHubIdeas";
import { useGetHubPassPeopleQuery } from "@api/productHubNeedsYou";

import { ComingSoonTag } from "../ComingSoon";
import { homeCopy as c, interviewCopy } from "../copy";
import { hubPath } from "../hubRoutes";
import { QuestionCard, checksLeft, useInterview } from "./IdeaInterview";
import { IdeaFacts, SimilarIdeas, useStartIdea } from "./IdeaParts";

const linkButton =
  "border-0 bg-transparent p-0 text-sm text-primary-500 underline-offset-2 hover:underline disabled:opacity-50";

/** Up to three people Settings suggests for the waiting question (chunk 07's people list). */
const usePeopleWhoKnow = (questionId: string | undefined) => {
  const { data } = useGetHubPassPeopleQuery(questionId ?? "", { skip: !questionId });
  return (data?.people ?? []).filter(x => x.suggested && x.name).slice(0, 3);
};

/**
 * The Hub's reply to a capture (canvas: Ideas · capture). The idea was saved and its interview
 * started the moment it was sent, so the reply fills in as the research pass finishes [FP-3136]:
 * what was understood (type and area, changeable), what was found (research findings with their
 * sources, and earlier ideas like it, linked as evidence with Undo), who knows this, then the one
 * question it couldn't look up. Answering it is the interview: there's no Start button. Left alone,
 * the question waits and nothing else is asked.
 */
export const FirstReply: React.FC<{
  result: HubCaptureResult;
  onIdea: (idea: HubIdea) => void;
}> = ({ result, onIdea }) => {
  const { idea, understood, similar } = result;
  const [changing, setChanging] = useState(false);
  const { start } = useStartIdea();
  const { data } = useInterview(idea.id);
  // Home asks only the first question; the conversation goes on on the idea's page.
  const answered = (data?.history ?? []).filter(q => q.status === "answered").length;
  const current = answered === 0 ? (data?.current ?? null) : null;
  const people = usePeopleWhoKnow(current?.id);
  const found = (data?.research ?? []).filter(r => r.outcome === "answered");
  const meta = [idea.type?.name, idea.area].filter(Boolean).join(" · ");
  const needsType = data?.waitingFor === "type" || (!idea.type && !data?.piece);
  const stopped = !current && !data?.working && data?.lastRun && data.lastRun.status !== "running";

  // A type picked after the capture: set the pieces up and start looking (the same call).
  const onFacts = (next: HubIdea) => {
    onIdea(next);
    if (next.type && !idea.type) void start(next).then(n => n && onIdea(n));
  };

  return (
    <article
      aria-label={c.reply}
      data-testid="understood-card"
      className="flex max-w-full flex-col border border-border-light bg-white"
    >
      <div className="flex flex-col gap-3 p-4">
        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
          <span className="text-[15px] font-semibold text-typography-900" data-testid="idea-title">
            {idea.title}
          </span>
          <span className="text-xs text-typography-700">
            {[meta, c.savedAsYourIdea].filter(Boolean).join(" · ")}
          </span>
          <button type="button" className={linkButton} onClick={() => setChanging(v => !v)}>
            {changing ? c.done : c.change}
          </button>
        </div>
        {understood.skipped !== null && (
          <p className="m-0 text-sm text-typography-900">{c.notUnderstood[understood.skipped]}</p>
        )}
        {(changing || needsType) && <IdeaFacts idea={idea} onChange={onFacts} />}
        {needsType && <p className="m-0 text-sm text-typography-700">{c.needsType}</p>}

        {data?.working && !current && !answered && (
          <div role="status" className="flex items-center gap-2 text-sm text-typography-700">
            <InlineLoading />
            <span>{c.looking}</span>
          </div>
        )}

        {(found.length > 0 || similar.length > 0 || (!data?.working && !needsType)) && (
          <div className="flex flex-col gap-2">
            <div className="text-xs font-semibold text-typography-700">{c.found}</div>
            {found.length > 0 && (
              <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
                {found.map((r, i) => (
                  <li key={i} className="text-sm text-typography-900">
                    {r.text} <span className="text-xs text-typography-700">· {r.sourceLabel}</span>
                  </li>
                ))}
              </ul>
            )}
            <SimilarIdeas ideaId={idea.id} similar={similar} />
            {/* The board's analytics and support-inbox findings: those sources aren't connected. */}
            <p
              aria-disabled
              className="m-0 flex items-center gap-1.5 text-[13px] text-[#8d8d8d]"
              data-testid="found-coming-soon"
            >
              {c.foundSoon} <ComingSoonTag />
            </p>
          </div>
        )}
        {people.length > 0 && (
          <p className="m-0 text-sm text-typography-700">
            {c.knows}{" "}
            {people.map((x, i) => (
              <React.Fragment key={x.userId}>
                {i > 0 && " · "}
                <strong className="font-semibold text-typography-900">{x.name}</strong>
                {x.tags[0] ? ` (${x.tags[0]})` : ""}
              </React.Fragment>
            ))}
          </p>
        )}
      </div>

      {current && (
        <div className="border-t border-border-light bg-[#f4f4f4] p-4">
          <QuestionCard
            ideaId={idea.id}
            card={current}
            compact
            passLabel={people[0]?.name ? c.passToName(people[0].name) : undefined}
            eyebrow={
              <div className="text-xs font-semibold text-[#0043ce]">
                {c.oneThing(answered + 1, answered + checksLeft(data))}
              </div>
            }
            footer={<p className="m-0 text-xs text-typography-700">{c.notNow}</p>}
          />
        </div>
      )}

      {!current && (answered > 0 || stopped) && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-border-light px-4 py-3 text-sm">
          {answered > 0 && <span className="text-typography-700">{c.answeredSoFar(answered)}</span>}
          {stopped && !answered && (
            <span className="text-typography-700">
              {data?.piece?.state === "locked" ? interviewCopy.locked(data.piece.name) : c.stopped}
            </span>
          )}
          <Link
            to={hubPath.idea(idea.id)}
            className="text-primary-500 no-underline hover:underline"
          >
            {c.carryOn}
          </Link>
        </div>
      )}
    </article>
  );
};
