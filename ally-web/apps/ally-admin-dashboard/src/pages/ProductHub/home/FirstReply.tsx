import React, { useState } from "react";

import { Link } from "react-router-dom";

import type { HubCaptureResult, HubIdea } from "@api/productHubIdeas";
import { useGetHubPassPeopleQuery } from "@api/productHubNeedsYou";

import { answerFirstCopy as af, homeCopy as c, liveCopy } from "../copy";
import { HubLoadingLine } from "../hubLive";
import { hubPath } from "../hubRoutes";
import { ResearchStrip, WorkedOut } from "./AnswerFirst";
import { useInterview } from "./IdeaInterview";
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
 * question it couldn't look up. Answering it is the interview: there's no Start button. Chunk 10f:
 * the questions are the chat under this card (`IdeaInterview`), answered from Home's composer.
 */
export const FirstReply: React.FC<{
  result: HubCaptureResult;
  onIdea: (idea: HubIdea) => void;
  /** Home is starting its interview (its pieces set up, the first pass started). */
  starting?: boolean;
  /**
   * Chunk 10q: "This was a question", in the Change menu only (before anything is answered).
   * Left out: the menu offers only the type and area.
   */
  onWasQuestion?: () => void;
  /** The interview's round, asked inside this reply (board: Answer first · Home). */
  children?: React.ReactNode;
}> = ({ result, onIdea, starting = false, onWasQuestion, children }) => {
  const { idea, understood, similar } = result;
  const [changing, setChanging] = useState(false);
  const [menu, setMenu] = useState(false);
  const { start, starting: startingHere } = useStartIdea();
  const { data } = useInterview(idea.id);
  const people = usePeopleWhoKnow(data?.current?.id);
  const found = (data?.research ?? []).filter(r => r.outcome === "answered");
  const meta = [idea.type?.name, idea.area].filter(Boolean).join(" · ");
  const needsType = data?.waitingFor === "type" || (!idea.type && !data?.piece);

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
          {/* Chunk 10q: the title is the way to the idea's page. */}
          <Link
            to={hubPath.idea(idea.id)}
            className="text-md font-semibold text-typography-900 underline decoration-gray-300 underline-offset-[3px] hover:decoration-current"
          >
            <span data-testid="idea-title">{idea.title}</span>
            <span aria-hidden="true"> ›</span>
          </Link>
          <span className="text-xs text-typography-700">
            {[meta, c.savedAsYourIdea].filter(Boolean).join(" · ")}
          </span>
          {changing ? (
            <button type="button" className={linkButton} onClick={() => setChanging(false)}>
              {c.done}
            </button>
          ) : (
            <span className="relative">
              <button
                type="button"
                className={`${linkButton} text-xs`}
                aria-haspopup="menu"
                aria-expanded={menu}
                onClick={() => setMenu(v => !v)}
              >
                {c.change}
                <span aria-hidden="true"> ▾</span>
              </button>
              {menu && (
                <span
                  role="menu"
                  className="absolute left-0 top-full z-10 mt-1 flex min-w-[180px] flex-col border border-solid border-border-light bg-white py-1 shadow-md"
                >
                  <button
                    type="button"
                    role="menuitem"
                    className="border-0 bg-transparent px-3 py-2 text-left text-sm text-typography-900 hover:bg-background-secondary"
                    onClick={() => {
                      setMenu(false);
                      setChanging(true);
                    }}
                  >
                    {af.changeTypeArea}
                  </button>
                  {onWasQuestion && (
                    <button
                      type="button"
                      role="menuitem"
                      className="border-0 bg-transparent px-3 py-2 text-left text-sm text-typography-900 hover:bg-background-secondary"
                      onClick={() => {
                        setMenu(false);
                        onWasQuestion();
                      }}
                    >
                      {c.wasQuestion}
                    </button>
                  )}
                </span>
              )}
            </span>
          )}
        </div>
        {understood.skipped !== null && (
          <p className="m-0 text-sm text-typography-900">{c.notUnderstood[understood.skipped]}</p>
        )}
        {(starting || startingHere) && <HubLoadingLine label={liveCopy.settingUp} />}
        {(changing || needsType) && (
          <IdeaFacts idea={idea} onChange={onFacts} showTitle={changing} />
        )}
        {needsType && <p className="m-0 text-sm text-typography-700">{c.needsType}</p>}

        {/* Never an empty "What I found" (audit #15). Chunk 10q: an older ally-be only. */}
        {!data?.checks && (found.length > 0 || similar.length > 0) && (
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
      {/* Phone leaves the research strip out (board: Phone); the question comes first. */}
      {data?.checks && (
        <div className="hidden md:block">
          <ResearchStrip data={data} />
        </div>
      )}
      {data?.checks && <WorkedOut ideaId={idea.id} rail={data.checks} />}
      {data?.checks && similar.length > 0 && (
        <div className="px-4 pb-3">
          <SimilarIdeas ideaId={idea.id} similar={similar} />
        </div>
      )}
      {children && <div className="flex flex-col gap-3">{children}</div>}
    </article>
  );
};
