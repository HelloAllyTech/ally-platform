import React, { useEffect } from "react";

import { Link, useLocation, useParams } from "react-router-dom";

import { useGetHubOpportunityPrdQuery, useGetHubOpportunityQuery } from "@api/productHubRoadmap";

import { prdDocCopy, roadmapCopy as c, shortDate } from "../copy";
import { hubPath } from "../hubRoutes";
import { useHubSignedIn } from "../useHubSignedIn";
import { linkButton } from "./OpportunityParts";
import { Lock, PrdActions, PrdBody } from "./Prd";

const asideCard = "border border-solid border-border-light bg-white p-4";
const asideHead = "m-0 mb-2 text-base font-semibold uppercase text-typography-700";

/**
 * An Opportunity's PRD on its own page (`/roadmap/:code/prd`), for deep links and sharing: every
 * section with the evidence behind each check, Copy for Claude Code and Download. The Opportunity
 * page opens the same PRD in place. An older document link (`/documents/:pieceKey`) lands here at
 * that section. Reopening happens on the idea's page, where pieces are reopened today.
 */
export const DocumentPage: React.FC = () => {
  const { code = "", pieceKey = "" } = useParams();
  const { hash } = useLocation();
  const { currentData: o } = useGetHubOpportunityQuery(code, { skip: !code });
  // Reopen goes to the idea's page, which only the person who raised it can open (audit #24).
  const { userId } = useHubSignedIn();
  const raiser = o?.shapedBy.people.find(p => p.raisedIt);
  const reopenHref =
    o && raiser && userId !== null && raiser.userId === userId ? hubPath.idea(o.ideaId) : null;
  const {
    data: prd,
    isLoading,
    isError,
    refetch,
  } = useGetHubOpportunityPrdQuery(code, {
    skip: !code,
  });

  // Scroll to the section a link names, once it's on the page.
  const target = hash ? decodeURIComponent(hash.slice(1)) : pieceKey ? `prd-${pieceKey}` : "";
  useEffect(() => {
    if (!prd || !target) return;
    document.getElementById(target)?.scrollIntoView({ block: "start" });
  }, [prd, target]);

  return (
    <div className="flex w-full flex-col" data-testid="opportunity-document">
      <div className="border-0 border-b border-solid border-border-light bg-white">
        <div className="flex flex-col gap-2.5 px-4 pb-4 pt-3 sm:px-6">
          <Link
            to={hubPath.opportunity(code)}
            className="self-start text-sm text-primary-500 no-underline max-md:hidden"
          >
            {prdDocCopy.checkView.back}
          </Link>
          <div className="flex flex-wrap items-center gap-3">
            {/* Basis 320px: on a phone the title takes the row and the actions go under it. */}
            <div className="flex min-w-0 flex-[1_1_320px] flex-col gap-1">
              <span className="text-sm text-typography-700">
                {o ? `${o.code} · ${o.title}` : code}
              </span>
              <h1 className="m-0 break-words text-2xl font-normal leading-8 text-typography-900">
                {prdDocCopy.checkView.title}
              </h1>
              <p className="m-0 text-sm text-typography-700">{prdDocCopy.checkView.intro}</p>
            </div>
            {prd && <PrdActions prd={prd} full />}
            {reopenHref && (
              <Link
                to={reopenHref}
                className="flex min-h-10 items-center px-2 text-base text-typography-700 no-underline"
              >
                {c.doc.reopen}
              </Link>
            )}
          </div>
        </div>
      </div>
      {isLoading && (
        <p className="m-0 px-4 py-4 sm:px-6 text-base text-typography-700">{c.prd.loading}</p>
      )}
      {isError && (
        <div className="flex items-center gap-3 px-4 py-4 text-base sm:px-6" role="alert">
          <span>{c.prd.failed}</span>
          <button type="button" className={linkButton} onClick={() => refetch()}>
            {c.retry}
          </button>
        </div>
      )}
      {prd && (
        <div className="flex flex-wrap items-start gap-6 px-4 pb-8 pt-4 sm:px-6">
          <nav
            aria-label={c.doc.onThisPage}
            className="flex max-w-[220px] flex-[1_1_180px] flex-col text-base"
          >
            <span className="px-3 pb-2 text-xs font-semibold uppercase text-typography-700">
              {c.doc.onThisPage}
            </span>
            {prd.sections.map(s => (
              <a
                key={s.pieceKey}
                href={`#prd-${s.pieceKey}`}
                className={`flex items-center gap-2 px-3 py-1.5 no-underline ${
                  target === `prd-${s.pieceKey}`
                    ? "font-medium text-typography-900 shadow-[inset_2px_0_0_theme(colors.primary.500)]"
                    : "text-typography-700"
                }`}
              >
                <Lock locked={s.state === "locked"} size={14} />
                {s.label}
              </a>
            ))}
          </nav>
          <article className="flex min-w-0 max-w-[760px] flex-[999_1_560px] flex-col gap-9 border border-solid border-border-light bg-white px-5 py-6 font-serif sm:px-10 sm:py-8 text-lg leading-[1.7] text-gray-800">
            <PrdBody prd={prd} headingLevel="h2" />
          </article>
          <aside className="flex min-w-0 flex-[1_1_280px] flex-col gap-4">
            <section className={asideCard}>
              <h2 className={asideHead}>{c.doc.checks}</h2>
              <ul className="m-0 list-none p-0">
                {prd.sections.map(s => (
                  <li
                    key={s.pieceKey}
                    className="flex items-center gap-2.5 border-0 border-t border-solid border-border-light py-2.5 text-base"
                  >
                    <Lock locked={s.state === "locked"} size={14} />
                    <a
                      href={`#prd-${s.pieceKey}`}
                      className="min-w-0 flex-1 text-typography-900 no-underline hover:underline"
                    >
                      {s.label}
                    </a>
                    <span className="whitespace-nowrap text-xs text-typography-700">
                      {c.prd.row(
                        s.met,
                        s.total,
                        s.state === "locked" ? shortDate(s.lockedAt) : null,
                      )}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
            <section className={`${asideCard} text-sm leading-normal text-typography-700`}>
              {c.doc.reopenNote}
            </section>
          </aside>
        </div>
      )}
    </div>
  );
};
