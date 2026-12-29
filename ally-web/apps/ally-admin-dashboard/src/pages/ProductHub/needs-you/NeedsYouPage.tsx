import React from "react";

import { useSearchParams } from "react-router-dom";

import { Button, Spinner } from "@ally-ui-mono/design-system";
import { useGetHubNeedsYouQuery } from "@api/productHubNeedsYou";

import { needsYouCopy as c } from "../copy";
import { hubWatch } from "../hubLive";
import { useOtherWaitingCount } from "./decisionRows";
import { DecidedButton } from "./DecisionsBar";
import { NEEDS_DECISION_PARAM, splitNeeds } from "./needsModel";
import { NeedsOverview } from "./NeedsOverview";
import { isNeedsShow, NEEDS_SHOW_PARAM, NeedsWork } from "./NeedsWork";
import { TodayShort } from "./TodayShort";
import { useShelf } from "../shelf/useShelf";

/**
 * Needs you (chunk 07; revamp R3, canvas board 3): what only you can answer as a list, each one
 * opening on its own under a "1 of N" bar (`NeedsOverview`): questions passed or sent back to me,
 * leader choices, "outside the bets" decisions, then the updates. `?q=` and `?d=` links open
 * their item. Only cards only you can answer are here; a question
 * about your own idea stays in that idea's conversation.
 */
export const NeedsYouPage: React.FC = () => {
  const { data, isLoading, isError, refetch } = useGetHubNeedsYouQuery(undefined, hubWatch(false));
  const [params] = useSearchParams();
  const others = useOtherWaitingCount();
  const { shelf } = useShelf();

  if (isLoading)
    return (
      <div className="p-6">
        <Spinner label={c.loading} showLabel />
      </div>
    );
  if (isError || !data)
    return (
      <div className="flex flex-wrap items-center gap-3 p-6 text-sm">
        <span className="text-typography-900">{c.loadFailed}</span>
        <Button variant="ghost" size="sm" onClick={() => refetch()}>
          {c.retry}
        </Button>
      </div>
    );

  // Revamp R7: the panel's Edits to review and Replies & mentions rows open their own list.
  const show = params.get(NEEDS_SHOW_PARAM);
  if (isNeedsShow(show))
    return (
      <div data-testid="product-hub-needs-you" className="flex min-h-full bg-background-secondary">
        <main className="flex min-w-0 flex-1 flex-col">
          <NeedsWork data={data} show={show} />
        </main>
      </div>
    );

  const { decisions } = splitNeeds(data);
  const asked = params.get(NEEDS_DECISION_PARAM);
  // Hub-fixes 12-10: an old link to a decision already made says so, above everything else.
  const staleDecision =
    !!asked &&
    !decisions.some(u => u.id === asked) &&
    !(data.betDecisions ?? []).some(b => b.id === asked);
  // 12-14: "all clear" only when nothing at all waits (a ready idea or a stuck Opportunity counts).
  const any =
    data.items.length ||
    decisions.length ||
    data.updates.length ||
    data.betDecisions?.length ||
    data.ready?.length ||
    data.stuck?.length ||
    data.edits?.length ||
    data.replies?.length ||
    others;

  return (
    <div data-testid="product-hub-needs-you" className="flex min-h-full bg-background-secondary">
      <main className="flex min-w-0 flex-1 flex-col">
        {any ? (
          <NeedsOverview
            data={data}
            stale={
              staleDecision ? (
                <p
                  role="status"
                  data-testid="product-hub-decision-gone"
                  className="m-0 border border-solid border-border-light bg-background-secondary px-4 py-3 text-sm text-typography-900"
                >
                  {c.decision.gone}
                </p>
              ) : null
            }
          />
        ) : (
          <div className="mx-auto flex w-full max-w-[1240px] flex-col gap-3.5 px-4 pb-6 pt-4 md:px-6 md:pt-5">
            {staleDecision && (
              <p
                role="status"
                data-testid="product-hub-decision-gone"
                className="m-0 border border-solid border-border-light bg-background-secondary px-4 py-3 text-sm text-typography-900"
              >
                {c.decision.gone}
              </p>
            )}
            <div className="flex justify-end empty:hidden">
              <DecidedButton />
            </div>
            {/* 12-29: the shelf over it says what waits and what comes next. */}
            {!shelf && <AllClear />}
          </div>
        )}
      </main>
    </div>
  );
};

const AllClear: React.FC = () => (
  <section
    data-testid="product-hub-all-clear"
    className="flex flex-col gap-2 border border-border-light bg-white p-6"
  >
    <h1 className="m-0 text-xl font-medium leading-7 text-typography-900">{c.allClear}</h1>
    <p className="m-0 text-sm text-typography-700">{c.allClearWhat}</p>
    <TodayShort />
  </section>
);
