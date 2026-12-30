import React, { useCallback, useEffect, useMemo, useState } from "react";

import { toast } from "sonner";

import { Button as DsButton, EmptyState } from "@ally-ui-mono/design-system";
import {
  useCreateGuardrailMutation,
  useGetGuardrailsQuery,
  useUpdateGuardrailMutation,
} from "@api";
import { Trash, Add } from "@assets";
import { NotionTable, ListToolbar, ActionConfirmationPopup, GuardrailSidePanel } from "@components";
import { ListError, ListLoading } from "@components/list-states/ListStates";
import { ButtonVariant } from "@components/types";
import { SORT_BY, SORT_ORDER, en, GUARDRAILS_TABLE_COLUMNS } from "@constants";
import { UpdateConversationalGuardrailInput } from "@types";

// Define table columns locally or in constants

export const GuardrailsManagement: React.FC = () => {
  const limit = 30;
  const [offset, setOffset] = useState<number>(0);
  const [guardrails, setGuardrails] = useState<any[]>([]);
  const [hasMore, setHasMore] = useState<boolean>(true);
  const [search, setSearch] = useState<string>("");
  const [isSidePanelOpen, setIsSidePanelOpen] = useState<boolean>(false);
  const [selectedGuardrails, setSelectedGuardrails] = useState<any[]>([]);
  const [selectedGuardrail, setSelectedGuardrail] = useState<any | null>(null);
  const [showDeleteConfirmationPopup, setShowDeleteConfirmationPopup] = useState<boolean>(false);

  // API Hooks
  const {
    data: guardrailsData,
    isFetching,
    isError,
    refetch,
  } = useGetGuardrailsQuery({
    search,
    limit,
    offset,
    sortBy: SORT_BY.CREATED_AT,
    order: SORT_ORDER.DESC as "ASC" | "DESC",
  });

  const [createGuardrail] = useCreateGuardrailMutation();
  const [updateGuardrail] = useUpdateGuardrailMutation();

  // Handle data updates
  useEffect(() => {
    const incoming = guardrailsData ?? [];
    setHasMore(incoming.length === limit);

    if (offset === 0) {
      setGuardrails(incoming);
    } else if (incoming.length > 0) {
      setGuardrails(prev => {
        const seen = new Set(prev.map(g => g.id));
        const merged = [...prev];
        for (const item of incoming) {
          if (!seen.has(item.id)) merged.push(item);
        }
        return merged;
      });
    }
  }, [guardrailsData, offset]);

  // Handlers
  const onSearchChange = (value: string) => {
    setSearch(value);
    setOffset(0);
  };

  const handleNewGuardrailClick = () => {
    // Open side panel with an empty guardrail template for creation
    setSelectedGuardrail({
      name: "",
      helperDialogue: "",
      actorDialogue: "",
      active: true,
    });
    setIsSidePanelOpen(true);
  };

  const handleCreateGuardrail = async (guardrail: any) => {
    try {
      const response = await createGuardrail(guardrail);
      if (response.error) {
        toast.error("Failed to create guardrail");
      } else {
        toast.success("Guardrail created successfully");
        setIsSidePanelOpen(false);
      }
    } catch {
      toast.error("Failed to create guardrail");
    }
  };

  const handleLoadMore = () => {
    if (isFetching || !hasMore) return;
    setOffset(prev => prev + limit);
  };

  const handleGuardrailSelect = (rowIndex: number) => {
    if (rowIndex !== null && guardrails?.length > 0) {
      setSelectedGuardrail(guardrails[rowIndex]);
      // If we implement a side panel for detailed editing/translations
      setIsSidePanelOpen(true);
    }
  };

  const handleSidePanelClose = () => {
    setIsSidePanelOpen(false);
    setSelectedGuardrail(null);
  };

  const handleUpdateTable = async (action: {
    columnId?: string;
    value?: any;
    rowIndex?: number;
    rowId?: string;
  }) => {
    const { columnId, value, rowId } = action;
    const item = guardrails.find(g => g.id === rowId);

    // Mandatory (system) guardrails cannot be disabled. Their dialogue text
    // stays editable, so only block attempts to set active=false.
    const isDeactivating =
      (columnId === "active" && value === false) || (columnId === "all" && value?.active === false);
    if (item?.mandatory && isDeactivating) {
      toast.error("This is a system guardrail and cannot be disabled.");
      return;
    }

    if (item && value !== undefined) {
      // If columnId is 'all', value is the full update object
      let updatePayload: UpdateConversationalGuardrailInput = {};

      if (columnId === "all") {
        updatePayload = value;
      } else {
        if (columnId === "name") updatePayload.name = value;
        if (columnId === "helperDialogue") updatePayload.helperDialogue = value;
        if (columnId === "actorDialogue") updatePayload.actorDialogue = value;
        if (columnId === "active") updatePayload.active = value;
      }

      // Saves are instant, so the only way back from a slip is an Undo that puts
      // the previous values back. One toast id per guardrail so a run of edits
      // replaces the toast instead of stacking them.
      const previous = Object.fromEntries(
        (Object.keys(updatePayload) as Array<keyof UpdateConversationalGuardrailInput>).map(key => [
          key,
          (item as any)[key],
        ]),
      ) as UpdateConversationalGuardrailInput;

      try {
        const response: any = await updateGuardrail({ id: item.id, guardrail: updatePayload });
        if (response.error) {
          toast.error("Failed to update guardrail");
        } else {
          toast.success(`Saved "${item.name}"`, {
            id: `guardrail-saved-${item.id}`,
            action: {
              label: "Undo",
              onClick: () => {
                void updateGuardrail({ id: item.id, guardrail: previous });
              },
            },
          });
        }
      } catch {
        toast.error("Failed to update guardrail");
      }
    }
  };

  const handleSelectionChange = useCallback((markedRows: any[]) => {
    setSelectedGuardrails(markedRows);
  }, []);

  const handleDeleteGuardrails = async (ids: string[]) => {
    if (ids.length === 0) return;

    // System guardrails are mandatory and cannot be deleted (delete = set
    // active=false). Skip them and warn rather than failing the whole batch.
    const deletableIds = ids.filter(id => !guardrails.find(g => g.id === id)?.mandatory);
    if (deletableIds.length < ids.length) {
      toast.error("System guardrails cannot be deactivated and were skipped.");
    }
    if (deletableIds.length === 0) {
      setShowDeleteConfirmationPopup(false);
      setSelectedGuardrails([]);
      return;
    }

    try {
      const results = await Promise.all(
        deletableIds.map(id => updateGuardrail({ id, guardrail: { active: false } })),
      );
      const hasError = results.some((r: any) => r.error);

      if (hasError) {
        toast.error("Failed to deactivate some guardrails");
      } else {
        toast.success(`Deactivated ${deletableIds.length} guardrail(s)`, {
          action: {
            label: "Undo",
            onClick: () => {
              deletableIds.forEach(id => void updateGuardrail({ id, guardrail: { active: true } }));
            },
          },
        });
        setShowDeleteConfirmationPopup(false);
        setSelectedGuardrails([]);
        setIsSidePanelOpen(false);
        setSelectedGuardrail(null);
      }
    } catch {
      toast.error("Failed to deactivate guardrails");
    }
  };

  // Build Table Data
  const tableData = useMemo(() => {
    return {
      data: guardrails.map(g => ({
        id: { value: g.id, disabled: false, rowId: g.id },
        // Mark system guardrails inline and lock their toggle. The suffix is
        // display-only — the side panel reads the raw guardrail, so its name
        // stays clean and editable.
        name: {
          value: g.mandatory ? `${g.name}  ·  System (always on)` : g.name,
          disabled: !!g.mandatory,
          rowId: g.id,
        },
        helperDialogue: { value: g.helperDialogue, disabled: false, rowId: g.id },
        actorDialogue: { value: g.actorDialogue, disabled: false, rowId: g.id },
        active: { value: g.active, disabled: !!g.mandatory, rowId: g.id },
        createdAt: {
          value: new Date(g.createdAt).toLocaleDateString(),
          disabled: true,
          rowId: g.id,
        },
      })),
      columns: GUARDRAILS_TABLE_COLUMNS,
    };
  }, [guardrails]);

  const listToolbarAction = useMemo(() => {
    return selectedGuardrails.length > 0
      ? {
          label: "Deactivate",
          variant: ButtonVariant.SECONDARY,
          icon: (
            <div className="w-3 h-3">
              <Trash />
            </div>
          ),
          onClick: () => setShowDeleteConfirmationPopup(true),
        }
      : {
          label: "Create new guardrail",
          variant: ButtonVariant.PRIMARY,
          icon: (
            <div className="w-5 h-5 flex items-center justify-center">
              <Add />
            </div>
          ),
          onClick: handleNewGuardrailClick,
        };
  }, [selectedGuardrails]); // handleNewGuardrailClick is stable or needs callback if dependencies change, but it's simpler here

  const tableFooter = (
    <div className="py-4">
      <DsButton variant="ghost" onClick={handleLoadMore} disabled={isFetching || !hasMore}>
        <span>+</span>{" "}
        <span>
          {isFetching ? en.common.loading : hasMore ? en.common.loadMore : en.common.noMoreData}
        </span>
      </DsButton>
    </div>
  );

  return (
    <div className="py-[2px] font-primary overflow-hidden relative">
      <div>
        <h1 className="text-2xl text-typography-900 pb-4 md:pb-6 font-secondary">
          {en.simulation.guardrails}
        </h1>
        <ListToolbar
          searchValue={search}
          onSearchChange={onSearchChange}
          action={listToolbarAction}
        />
        <div className="flex flex-col gap-4 h-[calc(100vh-100px)] relative mt-4 md:mt-[20px]">
          {guardrails.length === 0 && isError ? (
            <ListError what="the guardrails" onRetry={refetch} />
          ) : guardrails.length === 0 && isFetching ? (
            <ListLoading />
          ) : guardrails.length === 0 ? (
            <EmptyState
              title={search ? "No guardrails match." : "No guardrails yet."}
              description={
                search ? "Try a different search." : "Add one to set a rule for conversations."
              }
            />
          ) : (
            <NotionTable
              tableData={tableData}
              onRowChange={handleUpdateTable}
              onRowClick={handleGuardrailSelect}
              tableFooter={tableFooter}
              onSelectionChange={handleSelectionChange}
            />
          )}
        </div>

        <GuardrailSidePanel
          isOpen={isSidePanelOpen}
          onClose={handleSidePanelClose}
          selectedGuardrail={selectedGuardrail}
          onUpdate={(id, updates) =>
            handleUpdateTable({ rowId: id, columnId: "all", value: updates })
          }
          onCreate={handleCreateGuardrail}
        />

        {showDeleteConfirmationPopup && (
          <ActionConfirmationPopup
            isOpen={showDeleteConfirmationPopup}
            onClose={() => setShowDeleteConfirmationPopup(false)}
            title={`Deactivate ${selectedGuardrails.length > 1 ? "guardrails" : "guardrail"}`}
            description={`Deactivate ${selectedGuardrails.length} item(s)? They stop applying to conversations but are kept, and you can turn them back on from the Active column.`}
            primaryButton={{
              label: "Deactivate",
              onClick: () =>
                handleDeleteGuardrails(selectedGuardrails.map(g => g.id.value || g.id)),
              variant: ButtonVariant.DESTRUCTIVE,
            }}
            secondaryButton={{
              label: en.common.cancel,
              onClick: () => setShowDeleteConfirmationPopup(false),
              variant: ButtonVariant.SECONDARY,
            }}
          />
        )}
      </div>
    </div>
  );
};
