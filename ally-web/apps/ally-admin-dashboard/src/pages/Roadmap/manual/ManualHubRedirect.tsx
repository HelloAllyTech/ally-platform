import React from "react";

import { Navigate, useParams } from "react-router-dom";

import { FeatureToggleKey, ROUTES } from "@constants";
import { useUser } from "@hooks";
import { hasFeature } from "@utils";

/**
 * `/roadmap/manual[/:slug]`: a Product Hub holder is sent to the Hub's Manual, the same page if
 * there is one (chunk 10j). Everyone else gets `children`, the old Manual exactly as before. It sits
 * inside the route's existing gates (permission, `product_manual`, Roadmap role).
 */
export const ManualHubRedirect: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { features } = useUser();
  const { slug } = useParams<{ slug?: string }>();
  if (hasFeature(features ?? [], FeatureToggleKey.PRODUCT_HUB)) {
    const to = `${ROUTES.PRODUCT_HUB}/manual${slug ? `/${encodeURIComponent(slug)}` : ""}`;
    return <Navigate to={to} replace />;
  }
  return <>{children}</>;
};
