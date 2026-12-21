import React from "react";

import { Add, Edit, Eye, Unpublish, Archive, Delete, Play, Unarchive, Copy } from "@assets";
import {
  DataList,
  ActionButton,
  ColumnConfig,
  SimulationListSkeleton,
  EmptyState,
} from "@components";
import { Tag } from "@components/design-system-v2/adapters/Controls";
import { en, getSimulationCategoryLabel } from "@constants";
import { Simulation, SimulationStatus } from "@types";
import {
  formatDate,
  getStatusColor,
  formatSimulationUsage,
  formatCapitalizedEnum,
  isNonEmptyArray,
} from "@utils";

interface SimulationListProps {
  simulations: Simulation[];
  footer?: React.ReactNode;
  isLoading?: boolean;
  hasFilters?: boolean;
  onEdit?: (simulation: Simulation) => void;
  onView?: (simulation: Simulation) => void;
  onDelete?: (simulation: Simulation) => void;
  onPreview?: (simulation: Simulation) => void;
  onArchive?: (simulation: Simulation) => void;
  onUnpublish?: (simulation: Simulation) => void;
  onUnarchive?: (simulation: Simulation) => void;
  onDuplicate?: (simulation: Simulation) => void;
  onCreateSimulation?: () => void;
  currentUser?: any;
  isSuperAdmin?: boolean;
  /**
   * Create Roleplays is off for this admin: rows offer View (every status,
   * drafts included) and Preview, and nothing that writes.
   */
  readOnly?: boolean;
}

export const SimulationList: React.FC<SimulationListProps> = ({
  simulations,
  footer,
  isLoading = false,
  hasFilters = false,
  onEdit,
  onView,
  onDelete,
  onPreview,
  onArchive,
  onUnpublish,
  onUnarchive,
  onCreateSimulation,
  onDuplicate,
  currentUser,
  isSuperAdmin,
  readOnly = false,
}) => {
  // Handle loading state
  if (isLoading && !isNonEmptyArray(simulations)) {
    return <SimulationListSkeleton />;
  }

  // Handle empty state with filters
  if (!isNonEmptyArray(simulations) && hasFilters) {
    return <EmptyState title={en.simulation.noResultFound} subtitle={en.simulation.adjustFilter} />;
  }

  // Handle empty state without data
  if (!isNonEmptyArray(simulations) && readOnly) {
    return (
      <EmptyState
        title={en.contentAccess.viewOnlyEmptyTitle(en.contentAccess.roleplays)}
        subtitle={en.contentAccess.viewOnlyEmptySubtitle(
          en.contentAccess.roleplays,
          en.contentAccess.createRoleplaysToggle,
        )}
      />
    );
  }
  if (!isNonEmptyArray(simulations)) {
    return (
      <div className="flex font-primary items-center justify-center min-h-[60vh]">
        <div className="text-center max-w-md">
          <h2 className="text-2xl text-typography-900 mb-4">
            {en.simulation.createYourFirst}{" "}
            <span className="italic">{en.simulation.simulation}</span>
          </h2>
          <p className="text-typography-600 text-base mb-8 leading-relaxed font-primary">
            {en.simulation.newSimulationDescription}
          </p>
          <button
            onClick={onCreateSimulation}
            className="bg-primary-500 hover:bg-primary-600 text-base text-white px-6 py-3 rounded-none flex items-center gap-2 mx-auto font-primary transition-colors"
          >
            <Add />
            {en.simulation.createSimulation}
          </button>
        </div>
      </div>
    );
  }

  const showPreview = (simulation: Simulation) => {
    return simulation.isPreviewEnabled;
  };

  const handleArchive = (simulation: Simulation) =>
    simulation.status !== SimulationStatus.ARCHIVED
      ? onArchive?.(simulation)
      : onUnarchive?.(simulation);

  const isCreatorOrSuperAdmin = (simulation: Simulation) => {
    if (readOnly) return false;
    if (isSuperAdmin) return true;
    const createdBy = simulation.createdByUserId;
    return createdBy === currentUser?.id;
  };

  // Define columns configuration
  const columns: ColumnConfig<Simulation>[] = [
    {
      key: "simulation",
      label: en.simulation.simulation,
      width: "w-[50%] lg:w-[37%]",
      render: () => null,
    },
    {
      key: "actions",
      label: "",
      width: "w-[12%] lg:w-[11%]",
      render: () => null,
    },
    {
      key: "createdBy",
      label: en.simulation.createdBy,
      width: "w-[12%]",
      hidden: true,
      render: simulation => <span>{simulation.createdBy || "--"}</span>,
    },
    {
      key: "lastModified",
      label: en.simulation.lastModified,
      width: "w-[12%] lg:w-[10%]",
      hidden: true,
      render: simulation => <span>{formatDate(simulation.updatedAt)}</span>,
    },
    {
      key: "category",
      label: en.simulation.category,
      width: "w-[12%] lg:w-[10%]",
      render: simulation => {
        if (simulation.engine === "ROLEPLAY_LAB") {
          return (
            <Tag type="purple" size="sm" className="!m-0" data-testid="lab-roleplay-tag">
              {en.labRoleplayStudio.listTag}
            </Tag>
          );
        }
        const categoryLabel = getSimulationCategoryLabel(simulation.category);
        const fromLab = simulation.convertedFromLabCode
          ? en.labRoleplayStudio.convertedTag(simulation.convertedFromLabCode)
          : null;
        if (!categoryLabel) {
          return fromLab ? (
            <span className="text-xs text-typography-600">{fromLab}</span>
          ) : (
            <span className="text-typography-600">-</span>
          );
        }
        return (
          <div className="flex flex-col">
            <span className="text-sm text-typography-900">{categoryLabel}</span>
            {simulation.partnerOrgName && (
              <span className="text-xs text-typography-600 truncate">
                {simulation.partnerOrgName}
              </span>
            )}
          </div>
        );
      },
    },
    {
      key: "status",
      label: en.simulation.status,
      width: "w-[12%] lg:w-[10%]",
      render: simulation => (
        <div className="flex items-center">
          <div
            className={`w-auto py-1 rounded-full px-2 text-sm ${getStatusColor(simulation.status)}`}
          >
            {simulation.status === SimulationStatus.ACTIVE
              ? formatCapitalizedEnum(SimulationStatus.PUBLISHED)
              : formatCapitalizedEnum(simulation.status) || "--"}
          </div>
        </div>
      ),
    },
    {
      key: "usage",
      label: en.simulation.usage,
      width: "w-[10%]",
      hidden: true,
      render: simulation => <span>{formatSimulationUsage(Number(simulation.usage))}</span>,
    },
    {
      key: "preview",
      label: "",
      width: "w-[14%] lg:w-[10%]",
      render: simulation =>
        showPreview(simulation) ? (
          <button
            onClick={() => onPreview?.(simulation)}
            className="flex flex-row items-center space-x-1 text-sm transition-colors"
          >
            <Play />
            <span>{en.simulation.preview}</span>
          </button>
        ) : (
          <span className="text-typography-600">-</span>
        ),
    },
  ];

  /** A released Lab roleplay: withdrawn or archived in the Lab, never from this list. */
  const isLab = (simulation: Simulation) => simulation.engine === "ROLEPLAY_LAB";

  // Define actions configuration
  const actions: ActionButton<Simulation>[] = [
    {
      // Read-only inspection — opens the editor surface without any save
      // path, so a published simulation stays published. Only offered for
      // published/archived rows: a draft has nothing to protect (Edit opens
      // it directly, no status change involved).
      icon: <Eye />,
      tooltip: en.simulation.viewDetails,
      onClick: simulation => onView?.(simulation),
      // A read-only admin has no Edit to open a draft with, so View covers it.
      show: simulation => readOnly || simulation.status !== SimulationStatus.DRAFT,
    },
    {
      icon: <Edit />,
      tooltip: en.simulation.edit,
      // A Lab roleplay is turned into a normal one from its page before it can be edited.
      onClick: simulation => (isLab(simulation) ? onView?.(simulation) : onEdit?.(simulation)),
      show: simulation => isCreatorOrSuperAdmin(simulation),
    },
    {
      icon: <Unpublish />,
      tooltip: en.simulation.unpublish,
      onClick: simulation => onUnpublish?.(simulation),
      show: simulation =>
        !isLab(simulation) &&
        simulation.status !== SimulationStatus.DRAFT &&
        simulation.status !== SimulationStatus.ARCHIVED &&
        isCreatorOrSuperAdmin(simulation),
    },
    {
      icon: <Archive />,
      tooltip: en.simulation.archive,
      onClick: simulation => handleArchive(simulation),
      show: simulation =>
        !isLab(simulation) &&
        simulation.status !== SimulationStatus.DRAFT &&
        simulation.status !== SimulationStatus.ARCHIVED &&
        isCreatorOrSuperAdmin(simulation),
    },
    {
      icon: <Copy />,
      tooltip: en.simulation.duplicate,
      onClick: simulation => onDuplicate?.(simulation),
      show: simulation => !isLab(simulation) && !readOnly,
    },
    {
      icon: <Unarchive />,
      tooltip: en.simulation.unarchive,
      onClick: simulation => handleArchive(simulation),
      show: simulation =>
        !isLab(simulation) &&
        simulation.status === SimulationStatus.ARCHIVED &&
        isCreatorOrSuperAdmin(simulation),
    },
    {
      icon: <Delete />,
      tooltip: en.simulation.delete,
      onClick: simulation => onDelete?.(simulation),
      show: simulation => !isLab(simulation) && isCreatorOrSuperAdmin(simulation),
    },
  ];

  /**
   * What clicking the row's title or thumbnail does. Edit is the default for a draft the viewer
   * can author. A published or archived simulation opens read-only (View) instead, because Edit
   * there asks to move it back to draft and a stray click should never start that. Preview stays
   * as its own button and as the fallback when neither applies.
   */
  const openRow = (simulation: Simulation) => {
    if (
      !readOnly &&
      simulation.status === SimulationStatus.DRAFT &&
      isCreatorOrSuperAdmin(simulation)
    ) {
      onEdit?.(simulation);
    } else if (onView) {
      onView(simulation);
    } else if (showPreview(simulation)) {
      onPreview?.(simulation);
    }
  };

  const thumbnailConfig = {
    width: "w-[100px]",
    height: "h-[50px]",
    onClick: simulation => showPreview(simulation) && onPreview?.(simulation),
    show: showPreview,
  };

  const titleConfig = {
    width: "w-[44%] md:w-[40%] lg:w-[33%]",
    onClick: openRow,
  };

  return (
    <DataList
      items={simulations}
      columns={columns}
      actions={actions}
      footer={footer}
      thumbnailConfig={thumbnailConfig}
      titleConfig={titleConfig}
    />
  );
};
