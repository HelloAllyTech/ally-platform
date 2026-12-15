import React, { useEffect, useState } from "react";

import { Link, useNavigate } from "react-router-dom";
import { toast } from "sonner";

import { Modal } from "@ally-ui-mono/ui-shared";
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
 * 12-15, "Send to Builder": the leader ticks the repos (the PRD's mentions are ticked first) and
 * the Opportunity becomes a Builder session carrying its PRD. Builder opens with its first
 * message ready, as Builder's own "New build" does; planning, design approval and the build are
 * Builder's, unchanged.
 */
export const SendToBuilderDialog: React.FC<{
  o: HubOpportunity;
  open: boolean;
  onClose: () => void;
}> = ({ o, open, onClose }) => {
  const c = p.toBuilder;
  const navigate = useNavigate();
  const { data, isLoading } = useGetHubBuilderOptionsQuery(o.code, { skip: !open });
  const [send, sending] = useSendHubToBuilderMutation();
  const [picked, setPicked] = useState<string[]>([]);
  useEffect(() => {
    if (data) setPicked(data.proposed ?? []);
  }, [data]);
  const toggle = (repo: string) =>
    setPicked(v => (v.includes(repo) ? v.filter(r => r !== repo) : [...v, repo]));
  const may = !!data?.mayBuild;
  return (
    <Modal
      open={open}
      modalHeading={c.title}
      primaryButtonText={c.confirm}
      secondaryButtonText={c.cancel}
      primaryButtonDisabled={!may || !picked.length || sending.isLoading}
      onRequestSubmit={async () => {
        try {
          const r = await send({ code: o.code, repos: picked }).unwrap();
          toast.success(c.sent);
          onClose();
          navigate(
            ROUTES.BUILDER_SESSION(r.sessionId),
            r.openingMessage ? { state: { openingMessage: r.openingMessage } } : undefined,
          );
        } catch (e) {
          toast.error(hubErrorMessage(e, c.failed));
        }
      }}
      onRequestClose={onClose}
      size="sm"
    >
      <div className="flex flex-col gap-3" data-testid="send-to-builder-dialog">
        <p className="m-0 text-base text-typography-700">{c.intro}</p>
        {isLoading || !data ? (
          <p className="m-0 text-sm text-typography-700">{c.loading}</p>
        ) : !may ? (
          <p className="m-0 bg-warning-50 px-3 py-2 text-sm text-warning-600" role="alert">
            {c.noAccess}
          </p>
        ) : (
          <fieldset className="m-0 flex flex-col gap-1.5 border-0 p-0">
            <legend className="mb-1 text-sm font-semibold text-typography-900">{c.repos}</legend>
            {data.repos.map(r => (
              <label key={r.repo} className="flex cursor-pointer items-start gap-2 text-sm">
                <input
                  type="checkbox"
                  className="mt-1"
                  checked={picked.includes(r.repo)}
                  onChange={() => toggle(r.repo)}
                />
                <span className="flex flex-col">
                  <span className="font-medium text-typography-900">{r.repo}</span>
                  <span className="text-xs text-typography-700">{r.description}</span>
                </span>
              </label>
            ))}
            <p className="m-0 mt-1 text-xs text-typography-700">
              {picked.length ? c.proposed : c.none}
            </p>
          </fieldset>
        )}
      </div>
    </Modal>
  );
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
