import React from "react";

import { Link, useParams } from "react-router-dom";

import { InlineLoading } from "@ally-ui-mono/ui-shared";
import { useGetHubIdeaQuery } from "@api/productHubIdeas";

import { homeCopy, ideaCopy as c, shortDate } from "../copy";
import { hubPath } from "../hubRoutes";
import { IdeaActions, IdeaFacts, IdeaLink, IdeaStatusChip, SimilarNotes } from "./IdeaParts";
import { IdeaPieces } from "./IdeaPieces";

/**
 * One captured idea or note (`/product-hub/ideas/:id`): the person's own words, what was understood
 * (editable), its pieces and their evidence (chunk 05), what's linked as evidence, notes that look
 * similar, and the same actions as Home.
 * Only its owner can open it; anyone else gets "We couldn't find that idea."
 */
export const IdeaPage: React.FC = () => {
  const { id = "" } = useParams();
  const { data, isLoading, isError, error, refetch } = useGetHubIdeaQuery(id, { skip: !id });

  const frame = (children: React.ReactNode) => (
    <main
      data-testid="product-hub-idea"
      className="mx-auto flex w-full max-w-[880px] flex-col gap-5 px-4 py-6 md:px-8 md:py-10"
    >
      <Link
        to={hubPath.home()}
        className="self-start text-sm text-primary-500 no-underline hover:underline"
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
  return frame(
    <>
      <div className="flex flex-wrap items-center gap-2 text-sm text-typography-700">
        <span className="font-semibold uppercase tracking-wide">
          {idea.kind === "idea" ? c.kindIdea : c.kindNote}
        </span>
        {idea.kind === "idea" && <IdeaStatusChip idea={idea} />}
        <span>{c.captured(shortDate(idea.createdAt) ?? "")}</span>
      </div>
      <section className="flex flex-col gap-4 border border-border-light bg-white p-4 md:p-6">
        <IdeaFacts idea={idea} />
        <IdeaActions idea={idea} />
      </section>
      {idea.kind === "idea" && <IdeaPieces ideaId={idea.id} />}
      <section className="flex flex-col gap-2">
        <h2 className="m-0 text-base font-semibold text-typography-900">{c.theirWords}</h2>
        <blockquote className="m-0 whitespace-pre-wrap border-l-4 border-primary-500 bg-white px-4 py-3 text-[15px] leading-relaxed text-typography-900">
          {idea.words}
        </blockquote>
        {idea.source === "spoken" && (
          <p className="m-0 text-xs text-typography-700">{c.spokenNote}</p>
        )}
      </section>
      <section className="flex flex-col gap-2">
        <h2 className="m-0 text-base font-semibold text-typography-900">{c.evidence}</h2>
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
                <span className="text-typography-700"> · {l.ownerName ?? homeCopy.someone}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="m-0 text-sm text-typography-700">{c.noEvidence}</p>
        )}
      </section>
      <section className="flex flex-col gap-2">
        <h2 className="m-0 text-base font-semibold text-typography-900">{c.similar}</h2>
        {similar.length ? (
          <SimilarNotes ideaId={idea.id} similar={similar} />
        ) : (
          <p className="m-0 text-sm text-typography-700">{c.noSimilar}</p>
        )}
      </section>
    </>,
  );
};
