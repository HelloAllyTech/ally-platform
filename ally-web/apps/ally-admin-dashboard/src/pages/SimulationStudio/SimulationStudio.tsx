import React, { useEffect, useRef, useState } from "react";

import { useSelector } from "react-redux";
import { useNavigate, useSearchParams } from "react-router-dom";

import { Button as DsButton, Input, TabStrip } from "@ally-ui-mono/design-system";
import {
  Add,
  Close,
  Filter,
  Simulation as SimulationIcon,
  Pathway,
  Case,
  WandStars,
} from "@assets";
import {
  ActionConfirmationPopup,
  DeletePopup,
  SimulationList,
  PathwayList,
  SimulationPreview,
  FilterList,
  Button,
  OptionsPopup,
} from "@components";
import { ButtonVariant } from "@components/types";
import {
  DEFAULT_SIMULATION_STATUS_OPTIONS,
  en,
  PATH_STATUS_OPTIONS,
  SIMULATION_CATEGORY_FILTER_OPTIONS,
  SimulationStatus,
  FeatureToggleKey,
  isSuperDuperAdminRole,
  ROUTES,
} from "@constants";
import {
  useCanUseCourseCopilot,
  useContentAuthoring,
  useSimulations,
  useSimulationPathways,
  useSimulationCases,
  useTracks,
  useUser,
} from "@hooks";
import type { RootState } from "@store";
import { hasFeature } from "@utils";

const TAB_KEYS = {
  SIMULATIONS: "simulations",
  TRACKS: "tracks",
  CASES: "cases",
  COURSES: "courses",
};

const TABS_CONFIG = [
  { id: TAB_KEYS.SIMULATIONS, label: "Simulations" },
  { id: TAB_KEYS.TRACKS, label: "Tracks" },
  { id: TAB_KEYS.CASES, label: "Cases" },
  { id: TAB_KEYS.COURSES, label: "Courses" },
];

export type StudioTab = (typeof TAB_KEYS)[keyof typeof TAB_KEYS];

interface SimulationStudioProps {
  /**
   * Shown inside the Learning hub: no page title (the hub's section header stands in) and, with
   * `tab`, no tab strip.
   */
  embedded?: boolean;
  /** Pins the studio to one tab instead of reading `?tab=`, for the Learning hub's views. */
  tab?: StudioTab;
}

export const SimulationStudio: React.FC<SimulationStudioProps> = ({ embedded = false, tab }) => {
  const [isFilterOpen, setIsFilterOpen] = useState(false);
  const [selectedFilters, setSelectedFilters] = useState<Array<{ id: string; label: string }>>([]);
  const [isCreatePopupOpen, setIsCreatePopupOpen] = useState(false);
  const [searchValue, setSearchValue] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchValue.trim());
    }, 300);
    return () => clearTimeout(timer);
  }, [searchValue]);

  const createButtonRef = useRef<HTMLButtonElement>(null);
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  // Toggle AND edit grant — see the hook. Gates the "Course with Copilot" create option.
  const canUseCourseCopilot = useCanUseCourseCopilot();
  const { user } = useUser();
  const features = useSelector((state: RootState) => state.user.features);
  /**
   * One key for all four content types, replacing the old
   * `isSuperAdminRole(user?.role)` check. That check read the COLLAPSED single
   * role, which accepts only the retired SUPER_ADMIN/SUPER_DUPER_ADMIN names —
   * so a PLATFORM_ADMIN minted by the Ally admins tab held every content
   * permission on the backend and still saw the Tracks/Cases/Courses tabs
   * disappear.
   *
   * The route also carries `requiredFeature`, so reaching this component at
   * all means the toggle is on; this is the in-page belt to that braces, and
   * what the query `enabled` flags and create options read.
   */
  const hasContentAccess = hasFeature(features, FeatureToggleKey.CONTENT_MANAGEMENT);
  // Per type, inside the studio: a type whose Create toggle is off is
  // view-only — no create option, and rows offer View instead of Edit.
  const { canAuthorRoleplays, canAuthorCases, canAuthorCourses } = useContentAuthoring();
  const isSuperDuperAdmin = isSuperDuperAdminRole(user?.role);

  // Get active tab from URL params, default to SIMULATIONS
  const activeTab = tab ?? (searchParams.get("tab") || TAB_KEYS.SIMULATIONS);

  // The legacy "Tracks" (old tracks) screen is being wound down: creating new
  // old tracks is reserved for super-duper-admins. Hide the Create button on
  // that tab for everyone else (a plain super-admin included).
  const hideCreateButton = activeTab === TAB_KEYS.TRACKS && !isSuperDuperAdmin;

  // Use the custom hook for simulations
  const {
    simulations,
    currentSimulation,
    hasMore,
    isSimulationsLoading,
    isSimulationsFetching,
    isPreviewOpen,
    isUnpublishPopupOpen,
    isArchivePopupOpen,
    isDeletePopupOpen,
    isUnarchivePopupOpen,
    isEditPopupOpen,
    IsDuplicateSimulationPopupOpen,
    setIsPreviewOpen,
    setIsUnpublishPopupOpen,
    setIsArchivePopupOpen,
    setIsDeletePopupOpen,
    setIsUnarchivePopupOpen,
    setIsEditPopupOpen,
    setIsDuplicateSimulationPopupOpen,
    loadSimulations,
    handleNewSimulation,
    handleCreateSimulation,
    onEditIconClick,
    handleEditSimulation,
    handleViewSimulation,
    handleDeleteSimulation,
    onDeleteSimulation,
    handleChangeSimulationStatus,
    onArchiveSimulation,
    onUnarchiveSimulation,
    onPreviewSimulation,
    onUnpublishSimulation,
    onDuplicateSimulation,
    handleDuplicateSimulation,
  } = useSimulations({ selectedFilters, search: debouncedSearch });

  // Use the custom hook for pathways
  const {
    pathways,
    hasMore: hasMorePathways,
    isPathwaysLoading,
    isPathwaysFetching,
    currentPathway,
    isDuplicatePathwayPopupOpen,
    isUnpublishPathwayPopupOpen,
    isDeletePathwayPopupOpen,
    setIsDuplicatePathwayPopupOpen,
    setIsUnpublishPathwayPopupOpen,
    setIsDeletePathwayPopupOpen,
    loadPathways,
    handleNewPathway,
    onEditPathway,
    handleDeletePathway,
    onDeletePathway,
    handleUnpublishPathway,
    handleChangePathwayStatus,
    handleDuplicatePathway,
    onDuplicatePathway,
    isPathEditPopupOpen,
    setIsPathEditPopupOpen,
    handleEditPathway,
  } = useSimulationPathways({ selectedFilters, enabled: hasContentAccess });

  // Use the custom hook for Track 2.0 ("Courses")
  const {
    tracks,
    hasMore: hasMoreTracks,
    isTracksLoading,
    isTracksFetching,
    currentTrack,
    isDuplicateTrackPopupOpen,
    isUnpublishTrackPopupOpen,
    isDeleteTrackPopupOpen,
    isTrackEditPopupOpen,
    setIsDuplicateTrackPopupOpen,
    setIsUnpublishTrackPopupOpen,
    setIsDeleteTrackPopupOpen,
    setIsTrackEditPopupOpen,
    loadTracks,
    handleNewTrack,
    onEditTrack,
    handleEditTrack,
    handleDeleteTrack,
    onDeleteTrack,
    handleUnpublishTrack,
    handleArchiveTrack,
    handleUnarchiveTrack,
    isArchiveTrackPopupOpen,
    setIsArchiveTrackPopupOpen,
    isUnarchiveTrackPopupOpen,
    setIsUnarchiveTrackPopupOpen,
    handleChangeTrackStatus,
    handleDuplicateTrack,
    onDuplicateTrack,
  } = useTracks({ selectedFilters, enabled: hasContentAccess });

  // Use the custom hook for cases
  const {
    cases,
    hasMore: hasMoreCases,
    isCasesLoading,
    isCasesFetching,
    currentCase,
    isDuplicateCasePopupOpen,
    isUnpublishCasePopupOpen,
    isDeleteCasePopupOpen,
    setIsDuplicateCasePopupOpen,
    setIsUnpublishCasePopupOpen,
    setIsDeleteCasePopupOpen,
    loadCases,
    handleNewCase,
    onEditCase,
    handleDeleteCase,
    onDeleteCase,
    handleUnpublishCase,
    handleChangeCaseStatus,
    handleDuplicateCase,
    onDuplicateCase,
    isCaseEditPopupOpen,
    setIsCaseEditPopupOpen,
    handleEditCase,
  } = useSimulationCases({ selectedFilters, enabled: hasContentAccess });

  const handleFilterClick = () => {
    setIsFilterOpen(!isFilterOpen);
  };

  const handleFilterItemClose = (filter: { id: string; label: string }) => {
    setSelectedFilters(selectedFilters.filter(selectedFilter => selectedFilter.id !== filter.id));
  };

  const handleFilterClose = () => {
    setIsFilterOpen(false);
  };

  const handleApplyFilters = (filters: Array<{ id: string; label: string }>) => {
    setSelectedFilters(filters);
    setIsFilterOpen(false);
  };

  const openCreatePopup = () => {
    setIsCreatePopupOpen(true);
  };

  const handleTabChange = (tabId: string) => {
    setSearchParams({ tab: tabId });
    setSelectedFilters([]);
    setSearchValue("");
  };

  const createOptions = React.useMemo(
    () => [
      {
        id: en.simulation.newSimulation,
        label: en.simulation.newSimulation,
        icon: <SimulationIcon className="w-5 h-5" />,
        onClick: handleNewSimulation,
      },
      {
        id: en.simulation.newTrack,
        label: en.simulation.newTrack,
        icon: <Pathway className="w-5 h-5" />,
        onClick: handleNewPathway,
      },

      {
        id: "New Case",
        label: "New Case",
        icon: <Case className="w-5 h-5" />,
        onClick: handleNewCase,
      },

      {
        id: "New Course",
        label: "New Course",
        icon: <Pathway className="w-5 h-5" />,
        onClick: handleNewTrack,
      },

      // The chat-first way to make a course: the copilot interviews, proposes a blueprint, then
      // builds it. Sits right after "New Course" because it produces the same thing.
      {
        id: "Course with Copilot",
        label: en.courseCopilot.createOption,
        icon: <WandStars className="w-5 h-5" />,
        onClick: () => navigate(ROUTES.COURSE_COPILOT_NEW),
      },
      // UX2 (§1): a new assistant from the same menu, for the people who can make one.
      {
        id: "New assistant",
        label: en.nav.palette.newAssistant,
        icon: <WandStars className="w-5 h-5" />,
        onClick: () => navigate(ROUTES.CHATBOT_NEW),
      },
    ],
    [handleNewSimulation, handleNewPathway, handleNewCase, handleNewTrack, navigate],
  );

  const filteredCreateOptions = React.useMemo(() => {
    return createOptions.filter(option => {
      // Track 2.0 ("Courses") replaces the legacy Tracks screen for new
      // creation; hide "New track" unconditionally rather than by role.
      if (option.id === en.simulation.newTrack) {
        return false;
      }
      if (option.id === en.simulation.newSimulation) {
        return canAuthorRoleplays;
      }
      if (option.id === "New Case") {
        return hasContentAccess && canAuthorCases;
      }
      if (option.id === "New Course") {
        return hasContentAccess && canAuthorCourses;
      }
      if (option.id === "New assistant") {
        return hasFeature(features, FeatureToggleKey.WHATSAPP_BOT);
      }
      if (option.id === "Course with Copilot") {
        // Already includes Create Courses.
        return canUseCourseCopilot;
      }
      return true;
    });
  }, [
    createOptions,
    features,
    hasContentAccess,
    canUseCourseCopilot,
    canAuthorRoleplays,
    canAuthorCases,
    canAuthorCourses,
  ]);

  const renderFooter = () => {
    const isCasesTab = activeTab === TAB_KEYS.CASES;
    const isPathwaysTab = activeTab === TAB_KEYS.TRACKS;
    const isCoursesTab = activeTab === TAB_KEYS.COURSES;

    let hasMoreItems = hasMore;
    let isFetching = isSimulationsFetching;
    let loadMore = loadSimulations;

    if (isCasesTab) {
      hasMoreItems = hasMoreCases;
      isFetching = isCasesFetching;
      loadMore = loadCases;
    } else if (isPathwaysTab) {
      hasMoreItems = hasMorePathways;
      isFetching = isPathwaysFetching;
      loadMore = loadPathways;
    } else if (isCoursesTab) {
      hasMoreItems = hasMoreTracks;
      isFetching = isTracksFetching;
      loadMore = loadTracks;
    }

    if (!hasMoreItems) return null;
    return (
      <div className="flex justify-start mt-2">
        <DsButton variant="ghost" size="sm" onClick={() => loadMore(true)} disabled={isFetching}>
          + {isFetching ? en.common.loading : en.common.loadMore}
        </DsButton>
      </div>
    );
  };

  const renderHeader = () => {
    return (
      <div className={`flex items-center ${embedded ? "justify-end" : "justify-between"}`}>
        {!embedded && (
          <h1 className="text-2xl text-typography-900 font-secondary">{en.simulation.rolePlays}</h1>
        )}
        {!hideCreateButton && filteredCreateOptions.length > 0 && (
          <Button
            variant={ButtonVariant.PRIMARY}
            onClick={openCreatePopup}
            ref={createButtonRef}
            className="transition-colors h-[40px] pr-[20px]"
          >
            <Add />
            {en.common.create}
          </Button>
        )}
      </div>
    );
  };

  const renderFilterSection = () => {
    return (
      <div className="flex flex-row flex-wrap md:flex-nowrap gap-y-2 items-center justify-between border-b border-border-light pt-[2px] pb-[10px] pl-2 md:pl-5 relative">
        <div className="flex flex-row items-center">
          <DsButton
            variant="ghost"
            size="sm"
            iconOnly
            onClick={handleFilterClick}
            aria-label={en.common.filter}
            icon={<Filter />}
          />
          <div className="flex flex-row flex-wrap md:flex-nowrap items-center gap-2 ml-1 md:ml-3 md:h-[18px]">
            {selectedFilters?.map(filter => (
              <div
                key={filter.id}
                className="flex flex-row items-center gap-1 border border-border-light rounded-full px-2 py-1"
              >
                <span className="text-xs text-typography-800 font-regular">{filter.label}</span>

                <DsButton
                  variant="ghost"
                  size="sm"
                  iconOnly
                  onClick={() => handleFilterItemClose(filter)}
                  aria-label={`${en.common.removeFilter}: ${filter.label}`}
                  icon={<Close />}
                />
              </div>
            ))}
          </div>
        </div>
        {activeTab === TAB_KEYS.SIMULATIONS && (
          <div className="flex items-center gap-1 w-full max-w-xs ml-4 max-md:flex-1 max-md:min-w-[10rem]">
            <Input
              inputMode="search"
              enterKeyHint="search"
              value={searchValue}
              onChange={e => setSearchValue(e.target.value)}
              placeholder={en.common.search}
              aria-label={en.common.search}
            />
            {searchValue.length > 0 && (
              <DsButton
                variant="ghost"
                size="sm"
                iconOnly
                onClick={() => setSearchValue("")}
                aria-label={en.common.clearSearch}
                icon={<Close />}
              />
            )}
          </div>
        )}
        <FilterList
          isOpen={isFilterOpen}
          onClose={handleFilterClose}
          selectedFilters={selectedFilters}
          onApply={handleApplyFilters}
          options={
            activeTab === TAB_KEYS.TRACKS ? PATH_STATUS_OPTIONS : DEFAULT_SIMULATION_STATUS_OPTIONS
          }
          // Simulations filter by Category as well as Status; useSimulations
          // splits the mixed selection back into the two query params.
          sections={
            activeTab === TAB_KEYS.SIMULATIONS
              ? [
                  { title: en.simulation.status, options: DEFAULT_SIMULATION_STATUS_OPTIONS },
                  { title: en.simulation.category, options: SIMULATION_CATEGORY_FILTER_OPTIONS },
                ]
              : undefined
          }
        />
      </div>
    );
  };

  const renderContent = () => {
    switch (activeTab) {
      case TAB_KEYS.CASES:
        return (
          <PathwayList
            pathways={cases}
            isLoading={isCasesLoading}
            hasFilters={selectedFilters.length > 0}
            // View-only skips the "this moves it to draft" confirmation: nothing will be saved.
            onEdit={canAuthorCases ? onEditCase : handleEditCase}
            onDelete={handleDeleteCase}
            onDuplicate={handleDuplicateCase}
            onUnpublishPathway={handleUnpublishCase}
            onCreatePathway={canAuthorCases ? handleNewCase : undefined}
            footer={renderFooter()}
            isCases
            readOnly={
              canAuthorCases
                ? undefined
                : {
                    plural: en.contentAccess.cases,
                    toggleLabel: en.contentAccess.createCasesToggle,
                  }
            }
          />
        );
      case TAB_KEYS.TRACKS:
        return (
          <PathwayList
            pathways={pathways}
            isLoading={isPathwaysLoading}
            hasFilters={selectedFilters.length > 0}
            onEdit={onEditPathway}
            onDelete={handleDeletePathway}
            onDuplicate={handleDuplicatePathway}
            onUnpublishPathway={handleUnpublishPathway}
            footer={renderFooter()}
          />
        );
      case TAB_KEYS.COURSES:
        return (
          <PathwayList
            pathways={tracks}
            isCourses
            isLoading={isTracksLoading}
            hasFilters={selectedFilters.length > 0}
            onEdit={canAuthorCourses ? onEditTrack : handleEditTrack}
            onDelete={handleDeleteTrack}
            onDuplicate={handleDuplicateTrack}
            onUnpublishPathway={handleUnpublishTrack}
            onArchive={handleArchiveTrack}
            onUnarchive={handleUnarchiveTrack}
            onCreatePathway={canAuthorCourses ? handleNewTrack : undefined}
            footer={renderFooter()}
            readOnly={
              canAuthorCourses
                ? undefined
                : {
                    plural: en.contentAccess.courses,
                    toggleLabel: en.contentAccess.createCoursesToggle,
                  }
            }
          />
        );
      case TAB_KEYS.SIMULATIONS:
        return (
          <SimulationList
            simulations={simulations}
            isLoading={isSimulationsLoading}
            hasFilters={selectedFilters.length > 0 || debouncedSearch.length > 0}
            onEdit={onEditIconClick}
            onView={handleViewSimulation}
            onDelete={handleDeleteSimulation}
            onPreview={onPreviewSimulation}
            onArchive={onArchiveSimulation}
            onUnpublish={onUnpublishSimulation}
            onUnarchive={onUnarchiveSimulation}
            onCreateSimulation={handleCreateSimulation}
            onDuplicate={onDuplicateSimulation}
            footer={renderFooter()}
            currentUser={user}
            isSuperAdmin={hasContentAccess}
            readOnly={!canAuthorRoleplays}
          />
        );
      default:
        return null;
    }
  };

  const renderDeletePathwayTitle = () => {
    return (
      <h2 className="text-2xl font-medium font-primary">
        {en.simulation.deleteDescription}
        <span className="italic font-semibold ml-1">{en.simulation.pathway}?</span>
      </h2>
    );
  };

  return (
    <div className="min-h-full font-secondary">
      {renderHeader()}
      {!tab && (
        <div className="mb-ds-2 mt-ds-6 overflow-x-auto">
          <TabStrip
            items={TABS_CONFIG.map(t => ({ value: t.id, label: t.label }))}
            value={activeTab}
            onValueChange={value => handleTabChange(value)}
            label="Simulation studio sections"
            idPrefix="studio-tab"
          />
        </div>
      )}
      {renderFilterSection()}
      {renderContent()}
      <ActionConfirmationPopup
        isOpen={isUnpublishPopupOpen}
        onClose={() => setIsUnpublishPopupOpen(false)}
        title={en.simulation.unpublish}
        titleItalic={`${en.simulation.simulation}?`}
        description={en.simulation.unpublishDescription}
        primaryButton={{
          label: en.simulation.unpublish,
          onClick: () => handleChangeSimulationStatus(SimulationStatus.DRAFT),
          variant: ButtonVariant.PRIMARY,
        }}
        secondaryButton={{
          label: en.simulation.cancel,
          onClick: () => setIsUnpublishPopupOpen(false),
          variant: ButtonVariant.SECONDARY,
        }}
      />

      <ActionConfirmationPopup
        isOpen={isUnpublishPathwayPopupOpen}
        onClose={() => setIsUnpublishPathwayPopupOpen(false)}
        title={en.simulation.unpublish}
        titleItalic={`${en.simulation.pathway}?`}
        description={en.simulation.unpublishDescription}
        primaryButton={{
          label: en.simulation.unpublish,
          onClick: () => handleChangePathwayStatus(SimulationStatus.DRAFT),
          variant: ButtonVariant.PRIMARY,
        }}
        secondaryButton={{
          label: en.simulation.cancel,
          onClick: () => setIsUnpublishPathwayPopupOpen(false),
          variant: ButtonVariant.SECONDARY,
        }}
      />

      <ActionConfirmationPopup
        isOpen={isUnarchivePopupOpen}
        onClose={() => setIsUnarchivePopupOpen(false)}
        title={en.simulation.unarchive}
        titleItalic={`${en.simulation.simulation}?`}
        description={en.simulation.unarchiveDescription}
        primaryButton={{
          label: en.simulation.unarchive,
          onClick: () => handleChangeSimulationStatus(SimulationStatus.DRAFT),
          variant: ButtonVariant.PRIMARY,
        }}
        secondaryButton={{
          label: en.simulation.cancel,
          onClick: () => setIsUnarchivePopupOpen(false),
          variant: ButtonVariant.SECONDARY,
        }}
      />

      <ActionConfirmationPopup
        isOpen={isArchivePopupOpen}
        onClose={() => setIsArchivePopupOpen(false)}
        title={en.simulation.archive}
        titleItalic={`${en.simulation.simulation}?`}
        description={en.simulation.archiveDescription}
        primaryButton={{
          label: en.simulation.archive,
          onClick: () => handleChangeSimulationStatus(SimulationStatus.ARCHIVED),
          variant: ButtonVariant.DESTRUCTIVE,
        }}
        secondaryButton={{
          label: en.simulation.cancel,
          onClick: () => setIsArchivePopupOpen(false),
          variant: ButtonVariant.SECONDARY,
        }}
      />
      {currentSimulation && (
        <SimulationPreview
          simulation={currentSimulation}
          isOpen={isPreviewOpen}
          onClose={() => setIsPreviewOpen(false)}
        />
      )}
      <DeletePopup
        isOpen={isDeletePopupOpen}
        onClose={() => setIsDeletePopupOpen(false)}
        cardData={currentSimulation}
        onConfirmDelete={onDeleteSimulation}
      />
      <DeletePopup
        isOpen={isDeletePathwayPopupOpen}
        onClose={() => setIsDeletePathwayPopupOpen(false)}
        cardData={currentPathway}
        onConfirmDelete={onDeletePathway}
        title={renderDeletePathwayTitle()}
        description={en.simulation.deletePathwayDescription}
      />
      <ActionConfirmationPopup
        isOpen={isDuplicatePathwayPopupOpen}
        onClose={() => setIsDuplicatePathwayPopupOpen(false)}
        title={en.simulation.duplicate}
        titleItalic={en.simulation.pathway}
        description={en.simulation.duplicatePathwayDescription}
        primaryButton={{
          label: en.simulation.duplicate,
          onClick: () => onDuplicatePathway(currentPathway),
          variant: ButtonVariant.PRIMARY,
        }}
        secondaryButton={{
          label: en.simulation.cancel,
          onClick: () => setIsDuplicatePathwayPopupOpen(false),
          variant: ButtonVariant.SECONDARY,
        }}
      />
      {currentSimulation && (
        <ActionConfirmationPopup
          isOpen={isEditPopupOpen}
          onClose={() => setIsEditPopupOpen(false)}
          title={en.simulation.edit}
          titleItalic={en.simulation.simulation}
          description={en.simulation.editDescription}
          primaryButton={{
            label: en.simulation.edit,
            onClick: () => handleEditSimulation(currentSimulation),
            variant: ButtonVariant.PRIMARY,
          }}
          secondaryButton={{
            label: en.simulation.cancel,
            onClick: () => setIsEditPopupOpen(false),
            variant: ButtonVariant.SECONDARY,
          }}
        />
      )}
      <OptionsPopup
        isOpen={isCreatePopupOpen}
        onClose={() => setIsCreatePopupOpen(false)}
        options={filteredCreateOptions}
        anchorElement={createButtonRef.current}
        className="min-w-[220px]"
      />

      {currentPathway && (
        <ActionConfirmationPopup
          isOpen={isPathEditPopupOpen}
          onClose={() => setIsPathEditPopupOpen(false)}
          title={en.simulation.edit}
          titleItalic={en.simulation.pathway}
          description={en.simulation.editPathwayDescription}
          primaryButton={{
            label: en.simulation.edit,
            onClick: () => handleEditPathway(currentPathway),
            variant: ButtonVariant.PRIMARY,
          }}
          secondaryButton={{
            label: en.simulation.cancel,
            onClick: () => setIsPathEditPopupOpen(false),
            variant: ButtonVariant.SECONDARY,
          }}
        />
      )}
      <ActionConfirmationPopup
        isOpen={IsDuplicateSimulationPopupOpen}
        onClose={() => setIsDuplicateSimulationPopupOpen(false)}
        title={en.simulation.duplicate}
        titleItalic={en.simulation.simulation}
        description={en.simulation.duplicateSimulationDescription}
        primaryButton={{
          label: en.simulation.duplicate,
          onClick: () => handleDuplicateSimulation(currentSimulation),
          variant: ButtonVariant.PRIMARY,
        }}
        secondaryButton={{
          label: en.simulation.cancel,
          onClick: () => setIsDuplicateSimulationPopupOpen(false),
          variant: ButtonVariant.SECONDARY,
        }}
      />

      {/* Cases Popups */}
      <ActionConfirmationPopup
        isOpen={isUnpublishCasePopupOpen}
        onClose={() => setIsUnpublishCasePopupOpen(false)}
        title={en.simulation.unpublish}
        titleItalic="Case?"
        description={en.simulation.unpublishDescription}
        primaryButton={{
          label: en.simulation.unpublish,
          onClick: () => handleChangeCaseStatus(SimulationStatus.DRAFT),
          variant: ButtonVariant.PRIMARY,
        }}
        secondaryButton={{
          label: en.simulation.cancel,
          onClick: () => setIsUnpublishCasePopupOpen(false),
          variant: ButtonVariant.SECONDARY,
        }}
      />

      <DeletePopup
        isOpen={isDeleteCasePopupOpen}
        onClose={() => setIsDeleteCasePopupOpen(false)}
        cardData={currentCase}
        onConfirmDelete={onDeleteCase}
        title={
          <h2 className="text-2xl font-medium font-primary">
            {en.simulation.deleteDescription}
            <span className="italic font-semibold ml-1">Case?</span>
          </h2>
        }
        description={en.simulation.deletePathwayDescription}
      />

      <ActionConfirmationPopup
        isOpen={isDuplicateCasePopupOpen}
        onClose={() => setIsDuplicateCasePopupOpen(false)}
        title={en.simulation.duplicate}
        titleItalic="Case"
        description={en.simulation.duplicatePathwayDescription}
        primaryButton={{
          label: en.simulation.duplicate,
          onClick: () => onDuplicateCase(currentCase),
          variant: ButtonVariant.PRIMARY,
        }}
        secondaryButton={{
          label: en.simulation.cancel,
          onClick: () => setIsDuplicateCasePopupOpen(false),
          variant: ButtonVariant.SECONDARY,
        }}
      />

      {currentCase && (
        <ActionConfirmationPopup
          isOpen={isCaseEditPopupOpen}
          onClose={() => setIsCaseEditPopupOpen(false)}
          title={en.simulation.edit}
          titleItalic="Case"
          description={en.simulation.editPathwayDescription}
          primaryButton={{
            label: en.simulation.edit,
            onClick: () => handleEditCase(currentCase),
            variant: ButtonVariant.PRIMARY,
          }}
          secondaryButton={{
            label: en.simulation.cancel,
            onClick: () => setIsCaseEditPopupOpen(false),
            variant: ButtonVariant.SECONDARY,
          }}
        />
      )}

      {/* Course (Track 2.0) Popups */}
      <ActionConfirmationPopup
        isOpen={isUnpublishTrackPopupOpen}
        onClose={() => setIsUnpublishTrackPopupOpen(false)}
        title={en.simulation.unpublish}
        titleItalic="Course?"
        description={en.simulation.unpublishDescription}
        primaryButton={{
          label: en.simulation.unpublish,
          onClick: () => handleChangeTrackStatus(SimulationStatus.DRAFT),
          variant: ButtonVariant.PRIMARY,
        }}
        secondaryButton={{
          label: en.simulation.cancel,
          onClick: () => setIsUnpublishTrackPopupOpen(false),
          variant: ButtonVariant.SECONDARY,
        }}
      />

      <ActionConfirmationPopup
        isOpen={isArchiveTrackPopupOpen}
        onClose={() => setIsArchiveTrackPopupOpen(false)}
        title={en.simulation.archive}
        titleItalic="Course?"
        description={en.simulation.archiveCourseDescription}
        primaryButton={{
          label: en.simulation.archive,
          onClick: () => handleChangeTrackStatus(SimulationStatus.ARCHIVED),
          variant: ButtonVariant.PRIMARY,
        }}
        secondaryButton={{
          label: en.simulation.cancel,
          onClick: () => setIsArchiveTrackPopupOpen(false),
          variant: ButtonVariant.SECONDARY,
        }}
      />

      <ActionConfirmationPopup
        isOpen={isUnarchiveTrackPopupOpen}
        onClose={() => setIsUnarchiveTrackPopupOpen(false)}
        title={en.simulation.unarchive}
        titleItalic="Course?"
        description={en.simulation.unarchiveCourseDescription}
        primaryButton={{
          label: en.simulation.unarchive,
          onClick: () => handleChangeTrackStatus(SimulationStatus.DRAFT),
          variant: ButtonVariant.PRIMARY,
        }}
        secondaryButton={{
          label: en.simulation.cancel,
          onClick: () => setIsUnarchiveTrackPopupOpen(false),
          variant: ButtonVariant.SECONDARY,
        }}
      />

      <DeletePopup
        isOpen={isDeleteTrackPopupOpen}
        onClose={() => setIsDeleteTrackPopupOpen(false)}
        cardData={currentTrack}
        onConfirmDelete={onDeleteTrack}
        title={
          <h2 className="text-2xl font-medium font-primary">
            {en.simulation.deleteDescription}
            <span className="italic font-semibold ml-1">Course?</span>
          </h2>
        }
        description={en.simulation.deletePathwayDescription}
      />

      <ActionConfirmationPopup
        isOpen={isDuplicateTrackPopupOpen}
        onClose={() => setIsDuplicateTrackPopupOpen(false)}
        title={en.simulation.duplicate}
        titleItalic="Course"
        description={en.simulation.duplicatePathwayDescription}
        primaryButton={{
          label: en.simulation.duplicate,
          onClick: () => onDuplicateTrack(currentTrack),
          variant: ButtonVariant.PRIMARY,
        }}
        secondaryButton={{
          label: en.simulation.cancel,
          onClick: () => setIsDuplicateTrackPopupOpen(false),
          variant: ButtonVariant.SECONDARY,
        }}
      />

      {currentTrack && (
        <ActionConfirmationPopup
          isOpen={isTrackEditPopupOpen}
          onClose={() => setIsTrackEditPopupOpen(false)}
          title={en.simulation.edit}
          titleItalic="Course"
          description={en.simulation.editPathwayDescription}
          primaryButton={{
            label: en.simulation.edit,
            onClick: () => handleEditTrack(currentTrack),
            variant: ButtonVariant.PRIMARY,
          }}
          secondaryButton={{
            label: en.simulation.cancel,
            onClick: () => setIsTrackEditPopupOpen(false),
            variant: ButtonVariant.SECONDARY,
          }}
        />
      )}
    </div>
  );
};
