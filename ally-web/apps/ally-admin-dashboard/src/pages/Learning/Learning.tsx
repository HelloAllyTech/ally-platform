import React, { useMemo } from "react";

import { AdminHub } from "@components/admin-hub/AdminHub";
import { ROUTES } from "@constants";
import { useUser } from "@hooks";

import { LEARNING_COPY as COPY } from "./copy";
import { sectionsFor } from "./sections";

/**
 * Learning: one home for building and running courses and roleplays. Overview (what needs you),
 * Courses, Roleplays, Library and Learners, each holding the existing screens unchanged.
 *
 * Access is the sidebar's: a view opens only when its screen's sidebar item would show for this
 * person (`deriveNavigationItems`), so Learning never grants or removes access to anything. Each
 * screen's own route and ally-be still check their grants as before.
 */
export const Learning: React.FC = () => {
  const { filteredNavigationItems, isAuthLoading, permissions, features } = useUser();
  const sections = useMemo(
    () => sectionsFor(new Set(filteredNavigationItems.map(item => item.id))),
    [filteredNavigationItems],
  );
  // Nothing is decided until the grants are in: an empty list means "still loading" here, since
  // reaching this page at all needs the learning_hub switch.
  const loading = isAuthLoading || (!permissions?.length && !features?.length);

  return (
    <AdminHub
      base={ROUTES.LEARNING}
      copy={COPY}
      sections={sections}
      loading={loading}
      testId="learning"
      testIdPrefix="learning"
    />
  );
};
