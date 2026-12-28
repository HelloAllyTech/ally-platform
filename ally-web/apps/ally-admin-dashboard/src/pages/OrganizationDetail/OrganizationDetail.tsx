import { useState, useEffect, FC, useMemo, useCallback } from "react";

import { useSelector } from "react-redux";
import { useParams, useNavigate, useSearchParams } from "react-router-dom";
import { toast } from "sonner";

import { Button as DsButton, TabStrip } from "@ally-ui-mono/design-system";
import {
  useDisablePathMutation,
  useDisableSimulationMutation,
  useEnablePathMutation,
  useEnableSimulationMutation,
  useLazyGetTenantByIdQuery,
  useEnableCaseMutation,
  useDisableCaseMutation,
  useAddTracksToTenantMutation,
  useRemoveTracksFromTenantMutation,
  useLazyGetSimulationsQuery,
  useLazyGetScenarioPathsQuery,
  useLazyGetScenarioCasesQuery,
  useLazyGetTracksQuery,
} from "@api";
import { ArrowDown, Dot } from "@assets";
import {
  AllyOrgTab,
  OrganizationDetailLoader,
  SimulationsTab,
  PathTab,
  ScribeSettings,
  SimulationsSettings,
  TextHelplineSettings,
  CasesTab,
  CoursesTab,
  GroupsTab,
  BadgesTab,
  BrandingSettings,
  PartnerSsoSettings,
  BulkAccessBar,
} from "@components";
import type { BulkAccessConfig } from "@components";
import { en, ROUTES, FeatureToggleKey } from "@constants";
import { useAllyGuideAccess, useIsPlatformAdmin } from "@hooks";
import { RootState } from "@store";
import { AssignmentStatus, SimulationStatus, Tenant } from "@types";
import { hasFeature } from "@utils";

import { LabReleasesLoader } from "../../components/organization-access-details/LabReleasesLoader";

import type { RoleplayLabOrgReleaseItem } from "../../api/roleplayLabReleases";

enum TAB_IDS {
  SIMULATIONS = "simulations",
  PATH = "path",
  CASES = "cases",
  COURSES = "courses",
  GROUPS = "groups",
  BADGES = "badges",
  SCRIBE_SETTINGS = "scribeSettings",
  SIMULATION_SETTINGS = "simulationSettings",
  TEXT_HELPLINE = "textHelpline",
  BRANDING = "branding",
  PARTNER_SSO = "partnerSso",
  ALLY = "ally",
}

const defaultTabs = [
  { id: TAB_IDS.SIMULATIONS, label: en.userManagement.simulations },
  { id: TAB_IDS.PATH, label: en.userManagement.path },
  { id: TAB_IDS.CASES, label: en.userManagement.cases },
  { id: TAB_IDS.COURSES, label: en.userManagement.courses },
  { id: TAB_IDS.GROUPS, label: en.userManagement.groups },
  { id: TAB_IDS.BADGES, label: en.userManagement.badges },
  { id: TAB_IDS.SCRIBE_SETTINGS, label: en.userManagement.scribeSettings },
  { id: TAB_IDS.SIMULATION_SETTINGS, label: en.userManagement.simulationSettings },
  { id: TAB_IDS.TEXT_HELPLINE, label: en.userManagement.textHelpline },
  { id: TAB_IDS.BRANDING, label: en.orgBranding.tabLabel },
  { id: TAB_IDS.PARTNER_SSO, label: en.partnerSso.tabLabel },
  { id: TAB_IDS.ALLY, label: en.allyConsole.org.tabLabel },
];

export const OrganizationDetail: FC = () => {
  const [organization, setOrganization] = useState<Tenant | null>(null);
  const [searchValue, setSearchValue] = useState("");

  const { id = "" } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const features = useSelector((state: RootState) => state.user.features);
  const hasOrgDetailContentAccess = hasFeature(features, FeatureToggleKey.ORG_DETAIL_CONTENT_TABS);
  // Released Roleplay Lab roleplays get their own control on the Simulations tab (staff only).
  const hasRoleplayLab = hasFeature(features, FeatureToggleKey.ROLEPLAY_LAB);
  const [labReleases, setLabReleases] = useState<Map<number, RoleplayLabOrgReleaseItem>>();
  const onLabReleases = useCallback(
    (next: Map<number, RoleplayLabOrgReleaseItem>) => setLabReleases(next),
    [],
  );
  // The Ally tab is its own gate: the ally_guide_org toggle AND the Ally guide view permission, the
  // pair ally-be checks on every org-profile route. Not part of the content-tabs toggle above.
  const { canViewOrg: canViewAllyTab } = useAllyGuideAccess();
  // Partner sign-on: unrestricted platform admins only, as ally-be enforces.
  const isPlatformAdmin = useIsPlatformAdmin();
  const restrictedTenantIds = useSelector(
    (state: RootState) => state.user.user?.restrictedTenantIds ?? null,
  );
  const canViewPartnerSso = isPlatformAdmin && restrictedTenantIds === null;

  const filteredTabs = useMemo(() => {
    return defaultTabs.filter(tab => {
      if (tab.id === TAB_IDS.ALLY) return canViewAllyTab;
      if (tab.id === TAB_IDS.PARTNER_SSO) return canViewPartnerSso;
      // Content-access tabs stay gated, matching Tracks and Cases.
      if (
        tab.id === TAB_IDS.PATH ||
        tab.id === TAB_IDS.CASES ||
        tab.id === TAB_IDS.COURSES ||
        // Groups sits behind the same gate: limiting content to a group is
        // meaningless to an admin who cannot see the tabs that assign that
        // content in the first place.
        tab.id === TAB_IDS.GROUPS
      ) {
        return hasOrgDetailContentAccess;
      }
      return true;
    });
  }, [hasOrgDetailContentAccess, canViewAllyTab, canViewPartnerSso]);

  const [searchParams, setSearchParams] = useSearchParams();

  // Get active tab from URL params, default to first available tab
  const tabFromUrl = searchParams.get("tab");
  const activeTab = useMemo(() => {
    if (tabFromUrl && filteredTabs.some(tab => tab.id === tabFromUrl)) {
      return tabFromUrl;
    }
    return filteredTabs[0]?.id || TAB_IDS.SIMULATIONS;
  }, [tabFromUrl, filteredTabs]);

  // Fetch organization data
  const [getTenantById, { data: tenantsResponse, isLoading: isTenantsLoading }] =
    useLazyGetTenantByIdQuery();
  const [enableSimulation] = useEnableSimulationMutation();
  const [disableSimulation] = useDisableSimulationMutation();
  const [enablePathAccess] = useEnablePathMutation();
  const [disablePathAccess] = useDisablePathMutation();
  const [enableCaseAccess] = useEnableCaseMutation();
  const [disableCaseAccess] = useDisableCaseMutation();
  const [fetchSimulations] = useLazyGetSimulationsQuery();
  const [fetchPaths] = useLazyGetScenarioPathsQuery();
  const [fetchCases] = useLazyGetScenarioCasesQuery();
  const [fetchTracks] = useLazyGetTracksQuery();
  // Bumped after a bulk change so the tab underneath refetches its list.
  const [bulkReloadKey, setBulkReloadKey] = useState(0);
  const [addTracksToTenant] = useAddTracksToTenantMutation();
  const [removeTracksFromTenant] = useRemoveTracksFromTenantMutation();

  useEffect(() => {
    if (id) {
      getTenantById(id);
    }
  }, [id, getTenantById]);

  useEffect(() => {
    setOrganization(tenantsResponse);
  }, [tenantsResponse]);

  const refetchTenant = () => {
    getTenantById(id);
  };

  const handleToggleAccess = async (simulationId: number, enabled: boolean) => {
    try {
      if (enabled) {
        await enableSimulation({
          tenantId: id,
          scenarioIds: [simulationId],
        }).unwrap();
      } else {
        await disableSimulation({
          tenantId: id,
          scenarioIds: [simulationId],
        }).unwrap();
      }
    } catch (error: any) {
      toast.error(error?.data?.message || en.errors.failedUpdateAccess);
      throw error;
    }
  };

  const handleTogglePathAccess = async (pathId: number, enabled: boolean) => {
    try {
      if (enabled) {
        await enablePathAccess({
          tenantId: id,
          scenarioPathIds: [pathId],
        }).unwrap();
      } else {
        await disablePathAccess({
          tenantId: id,
          scenarioPathIds: [pathId],
        }).unwrap();
      }
    } catch (error: any) {
      toast.error(error?.data?.message || en.errors.pathUpdateFailed);
      throw error;
    }
  };

  const handleToggleCaseAccess = async (caseId: number, enabled: boolean) => {
    try {
      if (enabled) {
        await enableCaseAccess({
          tenantId: id,
          caseIds: [caseId],
        }).unwrap();
      } else {
        await disableCaseAccess({
          tenantId: id,
          caseIds: [caseId],
        }).unwrap();
      }
    } catch (error: any) {
      toast.error(error?.data?.message || en.errors.caseUpdateFailed);
      throw error;
    }
  };

  const handleToggleCourseAccess = async (trackId: string, enabled: boolean) => {
    try {
      if (enabled) {
        await addTracksToTenant({
          tenantId: id,
          trackIds: [trackId],
        }).unwrap();
      } else {
        await removeTracksFromTenant({
          tenantId: id,
          trackIds: [trackId],
        }).unwrap();
      }
    } catch (error: any) {
      toast.error(error?.data?.message || en.errors.courseUpdateFailed);
      throw error;
    }
  };

  // Every published item (up to BULK_LIMIT) that is / is not enabled for a tenant.
  const BULK_LIMIT = 1000;
  const bulkQuery = (tenantId: string, assigned: boolean) => ({
    limit: BULK_LIMIT,
    offset: 0,
    tenantId,
    status: SimulationStatus.ACTIVE,
    assignmentStatus: assigned ? AssignmentStatus.ASSIGNED : AssignmentStatus.UNASSIGNED,
  });
  const bulkConfigs: Record<string, BulkAccessConfig> = {
    [TAB_IDS.SIMULATIONS]: {
      noun: "simulations",
      fetchIds: async (tenantId, assigned) =>
        (await fetchSimulations(bulkQuery(tenantId, assigned) as any).unwrap()).data.map(
          (item: any) => item.id,
        ),
      enable: async ids => {
        await enableSimulation({ tenantId: id, scenarioIds: ids as number[] }).unwrap();
      },
    },
    [TAB_IDS.PATH]: {
      noun: "paths",
      fetchIds: async (tenantId, assigned) =>
        (await fetchPaths(bulkQuery(tenantId, assigned) as any).unwrap()).data.map(
          (item: any) => item.id,
        ),
      enable: async ids => {
        await enablePathAccess({ tenantId: id, scenarioPathIds: ids as number[] }).unwrap();
      },
    },
    [TAB_IDS.CASES]: {
      noun: "cases",
      fetchIds: async (tenantId, assigned) =>
        (await fetchCases(bulkQuery(tenantId, assigned) as any).unwrap()).data.map(
          (item: any) => item.id,
        ),
      enable: async ids => {
        await enableCaseAccess({ tenantId: id, caseIds: ids as number[] }).unwrap();
      },
    },
    [TAB_IDS.COURSES]: {
      noun: "courses",
      fetchIds: async (tenantId, assigned) =>
        (await fetchTracks(bulkQuery(tenantId, assigned) as any).unwrap()).data.map(
          (item: any) => item.id,
        ),
      enable: async ids => {
        await addTracksToTenant({ tenantId: id, trackIds: ids as string[] }).unwrap();
      },
    },
  };

  // Show skeleton loader while fetching organization data
  if (isTenantsLoading || !organization) {
    if (isTenantsLoading) {
      return <OrganizationDetailLoader />;
    }
    // Only show "not found" if query has finished but organization wasn't found
    return (
      <div className="flex items-center justify-center py-12">
        <span className="text-typography-600">{en.errors.OrganizationNotFound}</span>
      </div>
    );
  }

  const handleNavigate = () => {
    navigate(`${ROUTES.USER_MANAGEMENT}?tab=organizations`);
  };

  const getTabContent = (activeTab: string) => {
    switch (activeTab) {
      case TAB_IDS.SIMULATIONS:
        return (
          <>
            {hasRoleplayLab && id ? (
              <LabReleasesLoader tenantId={id} onChange={onLabReleases} />
            ) : null}
            <SimulationsTab
              organizationId={id}
              searchValue={searchValue}
              onSearchChange={setSearchValue}
              onToggleAccess={handleToggleAccess}
              labReleases={hasRoleplayLab ? labReleases : undefined}
            />
          </>
        );
      // TODO: Create new Tab Component which will be used to manage the cases and path access together
      case TAB_IDS.PATH:
        return (
          <PathTab
            organizationId={id}
            searchValue={searchValue}
            onSearchChange={setSearchValue}
            onToggleAccess={handleTogglePathAccess}
          />
        );
      case TAB_IDS.CASES:
        return (
          <CasesTab
            organizationId={id}
            searchValue={searchValue}
            onSearchChange={setSearchValue}
            onToggleAccess={handleToggleCaseAccess}
          />
        );
      case TAB_IDS.COURSES:
        return (
          <CoursesTab
            organizationId={id}
            searchValue={searchValue}
            onSearchChange={setSearchValue}
            onToggleAccess={handleToggleCourseAccess}
          />
        );
      case TAB_IDS.GROUPS:
        return <GroupsTab organizationId={id} />;
      case TAB_IDS.SCRIBE_SETTINGS:
        return <ScribeSettings tenantId={id} onUpdateTenant={refetchTenant} />;
      case TAB_IDS.BADGES:
        return (
          <BadgesTab
            organizationId={id}
            searchValue={searchValue}
            onSearchChange={setSearchValue}
          />
        );
      case TAB_IDS.SIMULATION_SETTINGS:
        return <SimulationsSettings organizationId={id} onUpdateTenant={refetchTenant} />;
      case TAB_IDS.TEXT_HELPLINE:
        return <TextHelplineSettings tenantId={id} />;
      case TAB_IDS.BRANDING:
        return <BrandingSettings tenantId={id} onUpdateTenant={refetchTenant} />;
      case TAB_IDS.PARTNER_SSO:
        return <PartnerSsoSettings tenantId={id} />;
      case TAB_IDS.ALLY:
        return <AllyOrgTab tenantId={id} />;
      default:
        return null;
    }
  };

  return (
    // Phones let the page scroll as a whole; the fixed-height frame with an inner scroller is md+.
    <div className="flex flex-col font-primary md:h-[100vh] md:overflow-hidden">
      <div className="flex-shrink-0">
        {/* Breadcrumbs */}
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2 text-base min-w-0">
            <DsButton variant="ghost" size="sm" onClick={() => handleNavigate()}>
              {en.userManagement.organization}
            </DsButton>
            <span className="-rotate-90">
              <ArrowDown />
            </span>
            <span className="text-primary-500 truncate">{organization.name}</span>
          </div>
        </div>

        {/* Organization Header */}
        <div className="flex items-center justify-between mb-2">
          <div className="flex flex-col items-start gap-1 md:flex-row md:items-center md:gap-3 min-w-0">
            <h1 className="text-2xl font-medium text-typography-900 break-words min-w-0">
              {organization.name}
            </h1>
            <div className="flex items-center gap-2 text-sm text-typography-800 whitespace-nowrap">
              <span>
                {en.userManagement.code}: {organization.code}
              </span>
              <span>
                <Dot />
              </span>
              <span>
                {organization?.userCount || 0}{" "}
                {Number(organization?.userCount) === 1
                  ? en.userManagement.user.toLowerCase()
                  : en.userManagement.users.toLowerCase()}
              </span>
            </div>
          </div>
        </div>

        {/* Tabs */}
        <div className="overflow-x-auto">
          <TabStrip
            items={filteredTabs.map(t => ({ value: t.id, label: t.label }))}
            value={activeTab}
            onValueChange={value => setSearchParams({ tab: value })}
            label="Organization sections"
            idPrefix="org-detail-tab"
          />
        </div>
      </div>

      <div className="md:flex-1 md:overflow-y-auto mt-4">
        {bulkConfigs[activeTab] && id && (
          <BulkAccessBar
            tenantId={id}
            config={bulkConfigs[activeTab]}
            onDone={() => setBulkReloadKey(k => k + 1)}
          />
        )}
        <div key={bulkReloadKey}>{getTabContent(activeTab)}</div>
      </div>
    </div>
  );
};

export default OrganizationDetail;
