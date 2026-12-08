import React, { useState } from "react";

import { Link, useParams } from "react-router-dom";

import { InlineLoading } from "@ally-ui-mono/ui-shared";
import { useGetHubIdeaQuery } from "@api/productHubIdeas";

import { homeCopy, ideaCopy as c, shortDate } from "../copy";
import { hubPath } from "../hubRoutes";
import { CaseProgress, CaseSoFar } from "./CaseSoFar";
import { IdeaInterview, useInterview } from "./IdeaInterview";
import { IdeaFacts, IdeaLink, IdeaStatusChip, SimilarIdeas } from "./IdeaParts";
import { IdeaPieces } from "./IdeaPieces";

/**
 * One idea (`/product-hub/ideas/:id`), beside My ideas (canvas: Ideas · interview open). At the top,
 * the card so far: its title, type and area, its state, and the quiet progress line. Under it, the
 * interview as one conversation, and beside it on a wide screen, the case so far. Everything else
 * the page held (what was understood, editable; the words; what's linked; similar ideas; each
 * piece with its evidence, chunk 05) sits behind "Your words · evidence · similar", so the
 * conversation is the page.
 * Only its owner can open it; anyone else gets "We couldn't find that idea."
 */
export const IdeaPage: React.FC = () => {
  const { id = "" } = useParams();
  const { data, isLoading, isError, error, refetch } = useGetHubIdeaQuery(id, { skip: !id });
  const interview = useInterview(id, !id || !data);
  const [details, setDetails] = useState(false);

  const frame = (children: React.ReactNode) => (
    <main
      data-testid="product-hub-idea"
      className="flex w-full max-w-[1280px] flex-col gap-4 px-4 py-5 md:px-6"
    >
      {/* My ideas is beside the idea from md up; a phone shows the idea alone. */}
      <Link
        to={hubPath.home()}
        className="self-start text-sm text-primary-500 no-underline hover:underline md:hidden"
      >
        ← {c.back}
      </Link>
      {children}
    </main>
  );

  if (isLoading) return frame(<InlineLoading />);
  if (isError || !data) {
    const missing = (error as { status?: unknown } | undefined)?.status === 404;
    return frame(
      <p className="m-0 border border-border-light bg-white p-5 text-sm text-typography-900">
        {missing ? c.notFound : c.loadFailed}{" "}
        {!missing && (
          <button
            type="button"
            onClick={() => void refetch()}
            className="border-0 bg-transparent p-0 text-sm text-primary-500 underline"
          >
            {homeCopy.retry}
          </button>
        )}
      </p>,
    );
  }

  const { idea, links, similar } = data;
  const meta = [idea.type?.name, idea.area].filter(Boolean).join(" · ");
  return frame(
    <>
      <section
        aria-label={c.cardSoFar}
        className="flex flex-col gap-3 border border-border-light bg-white px-4 py-3.5 md:px-5"
      >
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
          <h1
            className="m-0 min-w-0 text-xl font-normal text-typography-900"
            data-testid="idea-title"
          >
            {idea.title}
          </h1>
          {meta && <span className="text-sm text-typography-700">{meta}</span>}
          <IdeaStatusChip idea={idea} />
          <span className="flex-1" />
          <button
            type="button"
            aria-expanded={details}
            onClick={() => setDetails(v => !v)}
            className="min-h-8 border border-border-light bg-white px-3 text-[13px] text-typography-900 hover:bg-[#f4f4f4]"
          >
            {details ? c.hideDetails : c.details(links.length, similar.length)}
          </button>
        </div>
        <CaseProgress data={interview.data} />
      </section>

      {details && (
        <section
          aria-label={c.detailsTitle}
          data-testid="idea-details"
          className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[minmax(0,1fr)_320px]"
        >
          <div className="flex min-w-0 flex-col gap-4">
            <div className="flex flex-col gap-3 border border-border-light bg-white p-4">
              <IdeaFacts idea={idea} />
              <span className="text-xs text-typography-700">
                {c.captured(shortDate(idea.createdAt) ?? "")}
              </span>
            </div>
            <div className="flex flex-col gap-2">
              <h2 className="m-0 text-base font-semibold text-typography-900">{c.theirWords}</h2>
              <blockquote className="m-0 whitespace-pre-wrap border-l-4 border-primary-500 bg-white px-4 py-3 text-[15px] leading-relaxed text-typography-900">
                {idea.words}
              </blockquote>
              {idea.source === "spoken" && (
                <p className="m-0 text-xs text-typography-700">{c.spokenNote}</p>
              )}
            </div>
            <IdeaPieces ideaId={idea.id} />
          </div>
          <div className="flex min-w-0 flex-col gap-4">
            <div className="flex flex-col gap-2 border border-border-light bg-white p-4">
              <h2 className="m-0 text-sm font-semibold text-typography-900">{c.evidence}</h2>
              {links.length ? (
                <ul className="m-0 flex list-none flex-col gap-1 p-0">
                  {links.map(l => (
                    <li key={l.id} className="truncate text-sm">
                      <IdeaLink
                        idea={{ id: l.id, title: l.title } as never}
                        className="text-primary-500 no-underline hover:underline"
                      >
                        {l.title}
                      </IdeaLink>
                      <span className="text-typography-700">
                        {" "}
                        · {l.ownerName ?? homeCopy.someone}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="m-0 text-sm text-typography-700">{c.noEvidence}</p>
              )}
            </div>
            <div className="flex flex-col gap-2 border border-border-light bg-white p-4">
              <h2 className="m-0 text-sm font-semibold text-typography-900">{c.similar}</h2>
              {similar.length ? (
                <SimilarIdeas ideaId={idea.id} similar={similar} />
              ) : (
                <p className="m-0 text-sm text-typography-700">{c.noSimilar}</p>
              )}
            </div>
          </div>
        </section>
      )}

      <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
        <IdeaInterview ideaId={idea.id} idea={idea} />
        <div className="xl:sticky xl:top-0">
          <CaseSoFar ideaId={idea.id} data={interview.data} />
        </div>
      </div>
    </>,
  );
};
