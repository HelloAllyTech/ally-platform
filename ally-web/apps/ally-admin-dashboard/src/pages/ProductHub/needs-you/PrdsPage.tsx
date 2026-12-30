import React from "react";

import { useNavigate } from "react-router-dom";

import { decisionFeedCopy as c } from "../copy";
import { HubLoadFailed, HubLoadingLine } from "../hubLive";
import { hubPath } from "../hubRoutes";
import { useDecisionRows, isPrdRow } from "./decisionRows";
import { DecidedButton, DecidedContext } from "./DecisionsBar";
import { NeedsHead } from "./NeedsHead";
import { TodayShort } from "./TodayShort";
import { shelfCopy } from "../shelf/copy";
import { Shelf } from "../shelf/Shelf";
import { useShelf } from "../shelf/useShelf";

/**
 * Decisions › PRDs (12-30, owner: PRDs and Questions are two places). The shelf once there is a
 * metric; until then the PRDs that wait on a product owner, one card at a time, as before.
 */
export const PrdsPage: React.FC = () => {
  const { shelf, loading, failed, retry } = useShelf();
  const navigate = useNavigate();
  // What was decided is one list for both places; it has its own address.
  const showDecided = () => navigate(`${hubPath.needsYou()}?decided=1`);
  if (loading) return <HubLoadingLine label={shelfCopy.loading} className="p-6" />;
  return (
    <DecidedContext.Provider value={showDecided}>
      <div data-testid="product-hub-prds" className="flex min-h-full flex-col">
        {failed && (
          <HubLoadFailed label={shelfCopy.loadFailed} onRetry={retry} className="px-6 pt-4" />
        )}
        {shelf ? <Shelf shelf={shelf} action={<DecidedButton />} /> : !failed && <PrdCards />}
      </div>
    </DecidedContext.Provider>
  );
};

/** The PRDs one at a time, before there is a shelf. */
const PrdCards: React.FC = () => {
  const { rows, loading, markSeen } = useDecisionRows(undefined);
  const prds = rows.filter(isPrdRow);
  if (loading) return <HubLoadingLine label={shelfCopy.loading} className="p-6" />;
  return (
    <div className="mx-auto flex w-full max-w-[1240px] flex-col gap-3.5 px-4 pb-6 pt-4 md:px-6 md:pt-5">
      {prds.length ? (
        <NeedsHead rows={prds} inline={[]} markSeen={markSeen} />
      ) : (
        <>
          <div className="flex justify-end">
            <DecidedButton />
          </div>
          <section
            data-testid="hub-prds-empty"
            className="flex flex-col gap-2 border border-solid border-border-light bg-white p-6"
          >
            <h2 className="m-0 text-xl font-medium leading-7 text-typography-900">
              {shelfCopy.empty}
            </h2>
            <p className="m-0 text-sm text-typography-700">{c.prdsEmpty}</p>
          </section>
        </>
      )}
      <TodayShort only="prds" />
    </div>
  );
};
