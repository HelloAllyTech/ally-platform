import React from "react";

import { Link, useNavigate } from "react-router-dom";
import { toast } from "sonner";

import { hubErrorMessage } from "@api/productHub";
import {
  type HubOpportunity,
  useGetHubBuilderOptionsQuery,
  useSendHubToBuilderMutation,
} from "@api/productHubRoadmap";
import { ROUTES } from "@constants";

import { parityCopy as p } from "../copy";
import { card, cardHead } from "./OpportunityStage";

/**
 * 12-15, "Send to Builder", one click: the Opportunity becomes a Builder session carrying its PRD
 * and Builder opens with its first message ready. No repos are picked here: Builder's own plan
 * names the repos it changes, and the person approving the design confirms them. Planning, design
 * approval and the build are Builder's, unchanged.
 */
export const useSendToBuilder = (o: HubOpportunity | null | undefined, enabled = true) => {
  const c = p.toBuilder;
  const navigate = useNavigate();
  const { data } = useGetHubBuilderOptionsQuery(o?.code ?? "", { skip: !o || !enabled });
  const [sendMutation, state] = useSendHubToBuilderMutation();
  const mayBuild = data ? !!data.mayBuild : null;
  const send = async () => {
    if (!o || state.isLoading) return;
    if (mayBuild === false) {
      toast.error(c.noAccess);
      return;
    }
    try {
      const r = await sendMutation({ code: o.code }).unwrap();
      toast.success(c.sent);
      navigate(
        ROUTES.BUILDER_SESSION(r.sessionId),
        r.openingMessage ? { state: { openingMessage: r.openingMessage } } : undefined,
      );
    } catch (e) {
      toast.error(hubErrorMessage(e, c.failed));
    }
  };
  return { send, busy: state.isLoading, mayBuild };
};

/** 12-15: the Build card once it is in Builder: where Builder is, its pull requests, a way in. */
export const HubBuildCard: React.FC<{ o: HubOpportunity }> = ({ o }) => {
  const b = o.build;
  if (!b) return null;
  const c = p.buildCard;
  return (
    <section className={`${card} flex flex-col gap-2 px-5 py-4`} data-testid="opportunity-build">
      <div className="flex items-center justify-between gap-3">
        <h2 className={cardHead}>{c.title}</h2>
        <Link
          to={ROUTES.BUILDER_SESSION(b.sessionId)}
          className="shrink-0 text-sm text-primary-500 underline"
          data-testid="opportunity-build-open"
        >
          {c.open}
        </Link>
      </div>
      <p className="m-0 text-sm leading-normal text-typography-900" data-testid="build-status">
        {c.status(b.status, b.prs.length)}
      </p>
      {b.prs.length > 0 && (
        <ul className="m-0 flex list-none flex-col gap-1 p-0 text-sm">
          {b.prs.map(pr => (
            <li key={pr.url} className="flex min-w-0 items-center gap-2">
              <a
                href={pr.url}
                target="_blank"
                rel="noreferrer"
                className="truncate text-primary-500 underline"
              >
                {c.pr(pr.repo, pr.number)}
              </a>
              <span className="shrink-0 text-xs text-typography-700">
                {c.prState(pr.merged, pr.state)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
};
