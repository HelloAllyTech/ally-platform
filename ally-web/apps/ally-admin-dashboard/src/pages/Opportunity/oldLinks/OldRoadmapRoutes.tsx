import React from "react";

import { Navigate, useLocation, useParams } from "react-router-dom";

import { en } from "@constants";
import { useUser } from "@hooks";
import { holdsProductHub } from "@utils";

import { hubPath } from "../../ProductHub/hubRoutes";
import { ProductUpdates } from "../../ProductUpdates/ProductUpdates";

/** For someone without the Hub: the old Roadmap moved, and who can let them in. */
export const RoadmapMovedNotice: React.FC = () => {
  const copy = en.roadmapV2Closed;
  return (
    <main className="flex flex-col gap-3 p-6" data-testid="old-roadmap-closed">
      <h1 className="m-0 text-xl font-semibold text-typography-900">{copy.title}</h1>
      <p className="m-0 max-w-prose text-base text-typography-900">{copy.body}</p>
      <p className="m-0 max-w-prose text-sm text-typography-700">{copy.next}</p>
    </main>
  );
};

/**
 * An address of the old Roadmap, whose pages are gone (closed 2026-12-30). A Hub holder lands on the
 * Hub page that replaced it; anyone else reads that it moved. `keepQuery` carries the search and
 * hash along, for pages whose links pick a view or a card.
 */
export const OldRoadmapRedirect: React.FC<{ to: string; keepQuery?: boolean }> = ({
  to,
  keepQuery = false,
}) => {
  const { features } = useUser();
  const { search, hash } = useLocation();
  if (!holdsProductHub(features)) return <RoadmapMovedNotice />;
  return <Navigate to={keepQuery ? `${to}${search}${hash}` : to} replace />;
};

/** `/roadmap/manual[/:slug]`: the same page in the Hub's Manual. */
export const OldManualRedirect: React.FC = () => {
  const { slug } = useParams<{ slug?: string }>();
  return (
    <OldRoadmapRedirect to={`${hubPath.manual()}${slug ? `/${encodeURIComponent(slug)}` : ""}`} />
  );
};

/**
 * `/product-updates`, inside the route's EDIT_BLOG and `product_updates` gates: a Hub holder is sent
 * to the Hub's Updates, which shows the same updates. Everyone else gets the page itself.
 */
export const ProductUpdatesRoute: React.FC = () => {
  const { features } = useUser();
  if (holdsProductHub(features)) return <Navigate to={hubPath.updates()} replace />;
  return (
    <div className="h-full overflow-auto p-4 md:p-6">
      <ProductUpdates />
    </div>
  );
};
