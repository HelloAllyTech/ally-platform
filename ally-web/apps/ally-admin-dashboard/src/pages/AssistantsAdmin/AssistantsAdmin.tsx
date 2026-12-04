import React, { useMemo } from "react";

import { useGetFeatureTogglesQuery, useGetPermissionsQuery } from "@api";
import { AdminHub } from "@components/admin-hub/AdminHub";
import { ROUTES } from "@constants";

import { ASSISTANTS_ADMIN_COPY as COPY } from "./copy";
import { accessFrom, buildSections } from "./sections";

import "./assistantsAdmin.css";

/**
 * Ally staff's one home for running the Assistants product. Seven sections, each a job:
 * Overview (what needs you), Builders & credits, Pricing & costs, Safety, Defaults & library,
 * Support, and Launch & data. The page chrome (section tabs, view switcher, section intro) is
 * the shared admin hub's; this file only decides which sections this person may use.
 *
 * A section shows only when the staff member holds its grant (costs toggle, safety-pack curator
 * grant, or system access); ally-be checks the same grants on every call.
 */
export const AssistantsAdmin: React.FC = () => {
  const { data: permissions, isLoading: loadingPermissions } = useGetPermissionsQuery();
  const { data: features, isLoading: loadingFeatures } = useGetFeatureTogglesQuery();

  const sections = useMemo(() => {
    const access = accessFrom(
      permissions as string[] | undefined,
      features as string[] | undefined,
    );
    return buildSections().filter(s => s.allowed(access));
  }, [permissions, features]);

  return (
    <AdminHub
      base={ROUTES.ASSISTANTS_ADMIN}
      // FX2 §6: no section means none of the staff grants; one plain line, no grant names.
      copy={{ ...COPY, noAccessTitle: COPY.notForYou }}
      sections={sections}
      loading={loadingPermissions || loadingFeatures}
      testId="assistants-admin"
      testIdPrefix="aa"
    />
  );
};
