import React, { useState } from "react";

import {
  type HubActivityItem,
  useGetHubIdeaActivityQuery,
  useGetHubOpportunityActivityQuery,
} from "@api/productHubFrontDoor";

import { activityCopy as c, shortDate } from "./copy";

const who = (item: HubActivityItem): string =>
  item.actor.kind === "person"
    ? (item.actor.name ?? c.hub)
    : item.actor.kind === "agent"
      ? c.hubAgent
      : c.hub;

/** The list itself: one short line per event, who and when beside it. */
export const ActivityList: React.FC<{
  items: HubActivityItem[] | undefined;
  isLoading: boolean;
  isError: boolean;
  refetch: () => void;
}> = ({ items, isLoading, isError, refetch }) => {
  if (isLoading) return <p className="m-0 text-sm text-typography-700">{c.loading}</p>;
  if (isError)
    return (
      <p role="alert" className="m-0 flex items-center gap-3 text-sm">
        {c.failed}
        <button
          type="button"
          onClick={refetch}
          className="border-0 bg-transparent p-0 text-primary-500 underline"
        >
          {c.retry}
        </button>
      </p>
    );
  if (!items?.length) return <p className="m-0 text-sm text-typography-700">{c.empty}</p>;
  return (
    <ol className="m-0 flex list-none flex-col gap-1.5 p-0" data-testid="hub-activity">
      {items.map(item => (
        <li key={item.id} className="flex flex-wrap items-baseline gap-x-2 text-sm">
          <span className="min-w-0 text-typography-900">{item.text}</span>
          <span className="text-xs text-typography-700">
            {who(item)} · {shortDate(item.at) ?? ""}
          </span>
        </li>
      ))}
    </ol>
  );
};

/** On the idea page, inside Details: always open there, fetched only when Details is. */
export const IdeaActivity: React.FC<{ ideaId: string }> = ({ ideaId }) => {
  const q = useGetHubIdeaActivityQuery(ideaId);
  return (
    <div className="flex flex-col gap-2 border border-border-light bg-white p-4">
      <h2 className="m-0 text-sm font-semibold text-typography-900">{c.title}</h2>
      <ActivityList
        items={q.data?.items}
        isLoading={q.isLoading}
        isError={q.isError}
        refetch={q.refetch}
      />
    </div>
  );
};

/** On the Opportunity page: one quiet row that opens in place; fetched only once opened. */
export const OpportunityActivity: React.FC<{ code: string; className?: string }> = ({
  code,
  className,
}) => {
  const [open, setOpen] = useState(false);
  const q = useGetHubOpportunityActivityQuery(code, { skip: !open });
  return (
    <section className={className} data-testid="opportunity-activity">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(v => !v)}
        className="cursor-pointer border-0 bg-transparent p-0 text-[14px] text-primary-500"
      >
        {open ? c.hide : c.title}
      </button>
      {open && (
        <div className="mt-3">
          <ActivityList
            items={q.data?.items}
            isLoading={q.isLoading}
            isError={q.isError}
            refetch={q.refetch}
          />
        </div>
      )}
    </section>
  );
};
