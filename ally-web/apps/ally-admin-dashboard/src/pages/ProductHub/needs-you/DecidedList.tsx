import React from "react";

import { Link } from "react-router-dom";
import { toast } from "sonner";

import { Button } from "@ally-ui-mono/design-system";
import { hubErrorMessage } from "@api/productHub";
import {
  type HubDecidedCard,
  useGetHubDecisionHistoryQuery,
  useReopenHubDecisionCardMutation,
} from "@api/productHubDecisionCards";
import { type HubOwnerDecided, useGetHubOwnerDecidedQuery } from "@api/productHubOwnerDecisions";

import { decidedCopy as c, decisionFormatCopy, decisionStreamCopy, shortDate } from "../copy";
import { HubLoadFailed, HubLoadingLine } from "../hubLive";
import { hubPath } from "../hubRoutes";
import { answerSummary } from "./DecisionFormats";

/** "Today", else "22 Dec". */
const day = (iso: string | null | undefined, now = new Date()): string =>
  iso && new Date(iso).toDateString() === now.toDateString() ? c.today : (shortDate(iso) ?? "");

const Row: React.FC<{
  title: string;
  line: React.ReactNode;
  at: string | null | undefined;
  children?: React.ReactNode;
}> = ({ title, line, at, children }) => (
  <li
    data-testid="decided-row"
    className="flex flex-wrap items-center gap-x-4 gap-y-1 border-0 border-t border-solid border-border-light px-4 py-3 sm:flex-nowrap sm:px-6"
  >
    <div className="flex min-w-0 flex-1 basis-full flex-col gap-1 sm:basis-0">
      <span className="break-words text-sm font-semibold text-typography-900">{title}</span>
      <span className="break-words text-sm text-typography-700">{line}</span>
    </div>
    <span className="shrink-0 whitespace-nowrap text-xs text-typography-700">{day(at)}</span>
    <span className="flex shrink-0 justify-end whitespace-nowrap text-sm sm:w-[130px]">
      {children}
    </span>
  </li>
);

const OwnerRow: React.FC<{ d: HubOwnerDecided }> = ({ d }) => {
  const accepted = d.status === "accepted";
  const tail = accepted
    ? d.assignee === "builder"
      ? c.toBuilder
      : c.ledBy(d.assigneeUser?.name ?? null)
    : d.feedback
      ? `“${d.feedback}”`
      : null;
  return (
    <Row
      title={d.title ?? d.code ?? ""}
      at={d.decidedAt}
      line={
        <>
          <span
            className={`font-semibold ${accepted ? "text-success-700" : "text-destructive-600"}`}
          >
            {accepted ? c.accepted : c.rejected}
          </span>
          {tail ? ` · ${tail}` : ""}
        </>
      }
    >
      {d.code && (
        <Link to={hubPath.opportunity(d.code)} className="text-primary-500 no-underline">
          {c.open(d.code)}
        </Link>
      )}
    </Row>
  );
};

const CardRow: React.FC<{ card: HubDecidedCard; onReopened: (id: string) => void }> = ({
  card,
  onReopened,
}) => {
  const [reopen, reopening] = useReopenHubDecisionCardMutation();
  const answer = answerSummary(card, card.answer);
  return (
    <Row
      title={card.title}
      at={card.answeredAt}
      line={
        <>
          {card.answer?.optionKey ? c.picked(answer) : answer}
          {!card.canReopen && ` · ${decisionFormatCopy.reopenGone}`}
        </>
      }
    >
      {card.canReopen && (
        <Button
          variant="ghost"
          size="sm"
          disabled={reopening.isLoading}
          onClick={() =>
            void reopen(card.id)
              .unwrap()
              .then(() => {
                onReopened(card.id);
                toast.success(decisionStreamCopy.reopened);
              })
              .catch(e => toast.error(hubErrorMessage(e, decisionStreamCopy.undoFailed)))
          }
        >
          {decisionStreamCopy.reopen}
        </Button>
      )}
    </Row>
  );
};

/**
 * 12-24 (drawing 9): what I decided, newest first, in place of the card: the opportunities I
 * accepted or rejected and the agents' questions I answered (Reopen where the agent can take the
 * answer back). Back returns to the same card.
 */
export const DecidedList: React.FC<{
  waiting: number;
  onBack: () => void;
  onReopened: (id: string) => void;
}> = ({ waiting, onBack, onReopened }) => {
  const cards = useGetHubDecisionHistoryQuery();
  const owner = useGetHubOwnerDecidedQuery();
  const loading = cards.isLoading || owner.isLoading;
  const failed = cards.isError || owner.isError;
  const rows = [
    ...(cards.data ?? []).map(card => ({
      key: `card:${card.id}`,
      at: card.answeredAt ?? "",
      node: <CardRow card={card} onReopened={onReopened} />,
    })),
    ...(owner.data ?? []).map(d => ({
      key: `owner:${d.id}`,
      at: d.decidedAt ?? "",
      node: <OwnerRow d={d} />,
    })),
  ].sort((a, b) => b.at.localeCompare(a.at));

  return (
    <div
      data-testid="decided-list"
      className="mx-auto flex w-full max-w-[1240px] flex-col gap-4 px-4 pb-6 pt-4 md:px-6 md:pt-5"
    >
      <div className="-ml-4 self-start">
        <Button variant="ghost" size="sm" onClick={onBack}>
          {c.back(waiting)}
        </Button>
      </div>
      <section
        aria-labelledby="decided-title"
        className="border border-solid border-border-light bg-white"
      >
        <h1
          id="decided-title"
          className="m-0 px-4 py-4 text-lg font-semibold text-typography-900 sm:px-6"
        >
          {decisionStreamCopy.historyTitle}
        </h1>
        {failed && (
          <div className="border-0 border-t border-solid border-border-light px-4 py-3 sm:px-6">
            <HubLoadFailed
              label={c.failed}
              onRetry={() => {
                if (cards.isError) void cards.refetch();
                if (owner.isError) void owner.refetch();
              }}
            />
          </div>
        )}
        {loading ? (
          <HubLoadingLine className="px-4 pb-4 sm:px-6" />
        ) : rows.length ? (
          <ul className="m-0 list-none p-0">
            {rows.map(r => (
              <React.Fragment key={r.key}>{r.node}</React.Fragment>
            ))}
          </ul>
        ) : (
          !failed && (
            <p className="m-0 border-0 border-t border-solid border-border-light px-4 py-4 text-sm text-typography-700 sm:px-6">
              {decisionStreamCopy.historyEmpty}
            </p>
          )
        )}
      </section>
    </div>
  );
};
