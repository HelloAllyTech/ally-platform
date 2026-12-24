import { FC, useCallback, useEffect, useMemo, useState } from "react";

import { toast } from "sonner";

import { Button as DsButton } from "@ally-ui-mono/design-system";
import { FilterableMultiSelect, SelectItem } from "@ally-ui-mono/ui-shared";
import { Close, TooltipIcon, Trash } from "@assets";
import { Button, NotionTable } from "@components";
import { Select, Tooltip } from "@components/design-system-v2/adapters/Controls";
import {
  BEHAVIOURS_AND_STATES_INSTRUCTION_TABLE_COLUMNS,
  BEHAVIOURS_INSTRUCTION_CATEGORIES,
  BEHAVIOUR_STATES,
  en,
  FORM_FIELD_IDS,
} from "@constants";
import { useIsPlaceholderUsed } from "@hooks";
import { ButtonVariant } from "@src/components/types";
import { behaviourStateInstruction, HelperTagItem } from "@types";
import { effectiveBehaviourScore, sameBehaviourScore, validateBehaviourScore } from "@utils";

import { HelperTag } from "../helper-tag";
import { BehaviourScoreInput } from "./BehaviourScoreInput";
import { setBehaviourStates, statesCountingBehaviour } from "../states-editor/countedBehaviours";

import type { SimulationStateFormValue } from "../states-editor/types";

interface BehaviourRow {
  id?: string;
  category?: string;
  /** Per-hit points, -100..100. Unset means the category default (+10 / -10). */
  score?: number | null;
  behaviors?: string[];
  instructions?: string[];
  stateInstructions?: behaviourStateInstruction[];
}

interface BehavioursAndStatesInstructionProps {
  formMethods: any;
  id: string;
  isMandatory: boolean;
}

const STATE_NAMES_ROW_ID = "state-names-row";

// The two rubric categories ("Helper should do" / "Helper should not do")
// differ only by the word "not", and "not" is the first thing a narrow column
// clips — a truncated "Helper sho..." reads identically for both, which made it
// impossible to tell at a glance how a behaviour class was scored. So the
// category column is wide enough to hold the longer label in full, and each row
// additionally carries a colour accent (and colour-matched select text) so the
// rubric can be scanned without reading every cell. Colour is redundant with
// the now-untruncated text, never the only signal.
// Narrower category column on phones so the behaviour name keeps some room.
const RUBRIC_GRID =
  "grid grid-cols-[minmax(0,1fr)_9.5rem_4.75rem_40px] md:grid-cols-[1fr_248px_110px_40px]";
/** RHF field holding the states (FORM_FIELD_IDS.STATES); literal, as in StatesEditor. */
const STATES_FIELD = "states";

interface StateOption {
  id: string;
  label: string;
}

const rubricAccent = (isShould: boolean) =>
  isShould ? "border-l-success-400" : "border-l-destructive-400";

const rubricSelectTone = (isShould: boolean) =>
  isShould
    ? "[&_select]:!text-success-600 [&_select]:!font-medium"
    : "[&_select]:!text-destructive-600 [&_select]:!font-medium";

// A stable per-row id. The table identifies the row to mutate by this id, and
// the edit handler ignores changes whose rowId is null — so every row reaching
// the table must carry one.
const makeRowId = () => `temp-${Date.now()}-${Math.random().toString(36).slice(2)}`;

const createEmptyFormValue = (): BehaviourRow => ({
  id: makeRowId(),
  category: "",
  behaviors: [],
  instructions: [],
  stateInstructions: BEHAVIOUR_STATES.map(state => ({
    stateId: state.stateId,
    instruction: "",
  })),
});

export const BehavioursAndStatesInstruction: FC<BehavioursAndStatesInstructionProps> = ({
  formMethods,
  id,
  isMandatory,
}) => {
  const watchedFormData: BehaviourRow[] | undefined = formMethods.watch(id);
  const formData = useMemo(() => watchedFormData ?? [], [watchedFormData]);
  const watchedStateNames: { stateId: string; name: string }[] | undefined = formMethods.watch(
    FORM_FIELD_IDS.STATE_NAMES,
  );
  const stateNames = useMemo(() => watchedStateNames ?? [], [watchedStateNames]);
  const [selectedRows, setSelectedRows] = useState<string[]>([]);
  const [pendingRow, setPendingRow] = useState<{ category: string; score?: number } | null>(null);

  // Body-driven gate: the legacy per-state instruction columns and the
  // state-names header row only matter when the variant body actually
  // consumes `{behavior_instructions_json}` AND doesn't use the new
  // score-bounded states model (`{state_x_guidelines}`). That's the
  // Prompt #1 shape. For anything else — Prompt #2 (states), Prompt #3
  // (neither placeholder), or any lean variant — the per-state cells
  // are dead weight: their values would never reach the agent. Hide
  // them and the table collapses to a pure scoring rubric (category +
  // behaviours), which still drives the score-keeper via the
  // SHOULD_DO/SHOULD_NOT_DO → ±10 mapping in ally-be regardless of
  // what the prompt body references.
  const selectedMainPromptCode = formMethods.watch("selectedMainPromptCode") as string | undefined;
  const behaviorJsonLookup = useIsPlaceholderUsed(
    selectedMainPromptCode,
    "behavior_instructions_json",
  );
  const { isUsed: usesStateXGuidelines } = useIsPlaceholderUsed(
    selectedMainPromptCode,
    "state_x_guidelines",
  );
  // When no variant is selected (e.g. the variant picker is hidden by the
  // feature flag, or the scenario was authored before variants existed),
  // the runtime resolves to the default Prompt #1 — which has
  // {behavior_instructions_json} and no {state_x_guidelines}. The UI gate
  // mirrors that fallback so the per-state coaching columns stay visible
  // for legacy scenarios instead of disappearing into a "no_selection"
  // edge case. For loaded variants the gate evaluates against the
  // variant's actual reconciled body.
  const showLegacyStateColumns =
    behaviorJsonLookup.kind === "no_selection"
      ? true
      : behaviorJsonLookup.isUsed && !usesStateXGuidelines;

  useEffect(() => {
    if (formData.length === 0) {
      formMethods.setValue(id, [createEmptyFormValue()], { shouldDirty: false });
    }
  }, [formData.length, formMethods, id]);

  // Backfill ids on any row that lacks one (e.g. rows auto-populated from a
  // competency, or older drafts persisted before rows carried ids). Without an
  // id the table can't target the row, so its × / + controls do nothing. The
  // `some(!r.id)` guard makes this self-terminating; shouldDirty:false keeps it
  // from marking the form dirty or tripping competency auto-creation.
  useEffect(() => {
    if (formData.some(row => !row.id)) {
      const withIds = formData.map(row => (row.id ? row : { ...row, id: makeRowId() }));
      formMethods.setValue(id, withIds, { shouldDirty: false });
    }
  }, [formData, formMethods, id]);

  const stateNamesDict = useMemo(() => {
    return stateNames.reduce(
      (acc, curr) => ({ ...acc, [curr.stateId]: curr.name }),
      {} as Record<string, string>,
    );
  }, [stateNames]);

  const createTableRowObject = useCallback((behavior: BehaviourRow) => {
    const row: Record<string, any> = {
      id: { value: behavior?.id ?? "", disabled: false, rowId: behavior.id },
      category: { value: behavior?.category ?? "", disabled: false, rowId: behavior.id },
      behaviors: { value: behavior?.behaviors, disabled: false, rowId: behavior.id },
      // Shows what the row is worth (authored score, else +10 / -10).
      score: {
        value: effectiveBehaviourScore(behavior?.category, behavior?.score),
        disabled: false,
        rowId: behavior.id,
      },
    };

    BEHAVIOUR_STATES.forEach(state => {
      const stateInst = behavior.stateInstructions?.find(s => s.stateId === state.stateId);
      row[`stateInstruction_${state.stateId}`] = {
        value: stateInst?.instruction ?? "",
        disabled: false,
        rowId: behavior.id,
      };
    });

    return row;
  }, []);

  const createStateNamesRow = useCallback((names: Record<string, string>) => {
    const row: Record<string, any> = {
      id: { value: STATE_NAMES_ROW_ID, disabled: true, rowId: STATE_NAMES_ROW_ID },
      category: { value: "State names", disabled: true, rowId: STATE_NAMES_ROW_ID },
      behaviors: { value: [], disabled: true, rowId: STATE_NAMES_ROW_ID },
      score: { value: "", disabled: true, rowId: STATE_NAMES_ROW_ID },
      hideSelection: { value: true },
    };

    BEHAVIOUR_STATES.forEach(state => {
      row[`stateInstruction_${state.stateId}`] = {
        value: names[state.stateId] ?? "",
        disabled: false,
        rowId: STATE_NAMES_ROW_ID,
        placeholder: en.simulation.addStateName,
      };
    });

    return row;
  }, []);

  const tableData = useMemo(() => {
    // Drop the per-state-instruction columns from the unified table when
    // the variant doesn't use the legacy fixed-state coaching model.
    // Without those columns the state-names header row would render with
    // only "Category"/"Behaviours" cells (and nothing in them), so we
    // skip the header row too — leaving the table as a pure rules grid.
    const columns = BEHAVIOURS_AND_STATES_INSTRUCTION_TABLE_COLUMNS.filter(
      col => showLegacyStateColumns || !col.id.startsWith("stateInstruction_"),
    );

    const data = showLegacyStateColumns
      ? [
          createStateNamesRow(stateNamesDict),
          ...formData.map(behavior => createTableRowObject(behavior)),
        ]
      : formData.map(behavior => createTableRowObject(behavior));

    return { data, columns };
  }, [formData, stateNamesDict, createTableRowObject, createStateNamesRow, showLegacyStateColumns]);

  const handleAddRow = useCallback(() => {
    if (formData.length >= 10) {
      toast.error(en.errors.maxRowsBehavioursInstruction);
      return;
    }
    const formValue = createEmptyFormValue();
    formMethods.setValue(id, [...formData, formValue], { shouldDirty: true });
  }, [formMethods, id, formData]);

  const handleRowChange = useCallback(
    (action: {
      columnId?: string;
      value?: string | number | null | HelperTagItem[];
      rowId?: string;
    }) => {
      const { columnId, value, rowId } = action;
      if (columnId == null || rowId == null || value === undefined) return;

      if (columnId === "score" && rowId !== STATE_NAMES_ROW_ID) {
        const row = formData.find(r => r.id === rowId);
        // Emptying the cell means "use the category default".
        if (value === null || value === "") {
          formMethods.setValue(
            id,
            formData.map(r => (r.id === rowId ? { ...r, score: undefined } : r)),
            { shouldDirty: true },
          );
          return;
        }
        const check = validateBehaviourScore(String(value), row?.category);
        if ("error" in check) {
          toast.error(`Score: ${check.error}`);
          // The cell keeps what was typed until its data changes, so hand it a
          // fresh array to snap it back to the last valid score.
          formMethods.setValue(id, [...formData], { shouldDirty: false });
          return;
        }
        formMethods.setValue(
          id,
          formData.map(r => (r.id === rowId ? { ...r, score: check.value } : r)),
          { shouldDirty: true },
        );
        return;
      }

      if (rowId === STATE_NAMES_ROW_ID) {
        if (columnId.startsWith("stateInstruction_")) {
          const stateId = columnId.replace("stateInstruction_", "");
          const updatedArray = [...stateNames];
          const index = updatedArray.findIndex(s => s.stateId === stateId);
          if (index >= 0) {
            updatedArray[index] = { ...updatedArray[index], name: value as string };
          } else {
            updatedArray.push({ stateId, name: value as string });
          }
          formMethods.setValue(FORM_FIELD_IDS.STATE_NAMES, updatedArray, { shouldDirty: true });
        }
        return;
      }

      if (columnId.startsWith("stateInstruction_")) {
        const stateId = columnId.replace("stateInstruction_", "");
        const updatedFormData = formData.map(behavior => {
          if (behavior.id !== rowId) return behavior;
          const stateInstructions = [...(behavior.stateInstructions || [])];
          const existingIndex = stateInstructions.findIndex(s => s.stateId === stateId);
          if (existingIndex >= 0) {
            stateInstructions[existingIndex] = { stateId, instruction: value as string };
          } else {
            stateInstructions.push({ stateId, instruction: value as string });
          }
          return { ...behavior, stateInstructions };
        });
        formMethods.setValue(id, updatedFormData, { shouldDirty: true });
      } else {
        const updatedFormData = formData.map(behavior => {
          if (behavior.id !== rowId) return behavior;
          const next = { ...behavior, [columnId]: value };
          // A score authored for one category can be invalid for the other
          // (+50 on "should not do"); fall back to the new category's default.
          if (
            columnId === "category" &&
            typeof next.score === "number" &&
            !validateBehaviourScore(String(next.score), next.category).ok
          ) {
            next.score = undefined;
          }
          return next;
        });
        formMethods.setValue(id, updatedFormData, { shouldDirty: true });
      }
    },
    [formMethods, id, formData, stateNames],
  );

  const handleDeleteSelectedRows = useCallback(() => {
    const updatedFormData = formData.filter(behavior => !selectedRows.includes(behavior.id));
    formMethods.setValue(id, updatedFormData, { shouldDirty: true });
    setSelectedRows([]);
  }, [formMethods, id, formData, selectedRows]);

  // Flattened rows for scoring rubric view: one row per (behaviour tag, category) pair.
  const rubricRows = useMemo(() => {
    const rows: {
      rowId: string;
      tag: HelperTagItem;
      isShould: boolean;
      category?: string;
      score?: number | null;
    }[] = [];
    for (const row of formData) {
      if (!row.behaviors?.length) continue;
      const isShould = row.category === "SHOULD_DO";
      for (const tag of row.behaviors as unknown as HelperTagItem[]) {
        if (tag?.id) {
          rows.push({
            rowId: row.id ?? "",
            tag,
            isShould,
            category: row.category,
            score: row.score,
          });
        }
      }
    }
    return rows;
  }, [formData]);

  // Behaviours that count per state (IDEA-0930), set from each behaviour's row.
  const watchedStates =
    (formMethods.watch(STATES_FIELD) as SimulationStateFormValue[] | undefined) ?? [];
  const stateOptions: StateOption[] = watchedStates
    .filter(state => state?.id && state.name?.trim())
    .map(state => ({ id: state.id, label: state.name.trim() }));
  const showStates = stateOptions.length > 0;
  const grid = RUBRIC_GRID;
  const allBehaviourIds = rubricRows.map(row => row.tag.id);

  const handleBehaviourStatesChange = (
    behaviourId: string,
    behaviourName: string,
    ids: string[],
  ) => {
    const current =
      (formMethods.getValues(STATES_FIELD) as SimulationStateFormValue[] | undefined) ?? [];
    const { states, blocked } = setBehaviourStates(current, behaviourId, ids, allBehaviourIds);
    if (blocked.length) {
      toast.error(en.countedBehaviours.lastInState(behaviourName, blocked));
    }
    formMethods.setValue(STATES_FIELD, states, { shouldDirty: true });
  };

  const handleRemoveBehaviourFromRow = useCallback(
    (rowId: string, tagId: string) => {
      const updatedFormData = formData
        .map(row => {
          if (row.id !== rowId) return row;
          const newBehaviors = (row.behaviors as unknown as HelperTagItem[]).filter(
            t => t.id !== tagId,
          );
          return { ...row, behaviors: newBehaviors };
        })
        .filter(row => (row.behaviors as unknown as HelperTagItem[]).length > 0);
      const nextData = updatedFormData.length > 0 ? updatedFormData : [createEmptyFormValue()];
      formMethods.setValue(id, nextData, {
        shouldDirty: true,
      });
    },
    [formData, formMethods, id],
  );

  // Moves one behaviour to the row that carries the given category AND score,
  // creating that row when none has room. A row holds up to 5 behaviours that
  // share a category and a score, so changing either one for a single behaviour
  // means changing which row it lives in. `score` undefined is "category default".
  const moveTagToRow = useCallback(
    (rowId: string, tagId: string, target: { category: string; score?: number }) => {
      const tag = (
        formData.find(r => r.id === rowId)?.behaviors as unknown as HelperTagItem[]
      )?.find(t => t.id === tagId);
      if (!tag) return;
      const withoutTag = formData.map(row =>
        row.id !== rowId
          ? row
          : {
              ...row,
              behaviors: (row.behaviors as unknown as HelperTagItem[]).filter(t => t.id !== tagId),
            },
      );
      const targetRow = withoutTag.find(
        row =>
          row.category === target.category &&
          sameBehaviourScore(row.score, target.score) &&
          (row.behaviors as unknown as HelperTagItem[]).length < 5,
      );
      const finalData = targetRow
        ? withoutTag.map(row =>
            row.id === targetRow.id
              ? { ...row, behaviors: [...(row.behaviors as unknown as HelperTagItem[]), tag] }
              : row,
          )
        : [
            ...withoutTag,
            {
              ...createEmptyFormValue(),
              category: target.category,
              score: target.score,
              behaviors: [tag],
            },
          ];
      const cleaned = finalData.filter(
        row => (row.behaviors as unknown as HelperTagItem[]).length > 0,
      );
      formMethods.setValue(id, cleaned.length > 0 ? cleaned : [createEmptyFormValue()], {
        shouldDirty: true,
      });
    },
    [formData, formMethods, id],
  );

  // A new category resets the score to that category's default: a score of +50
  // is not valid for "should not do", and carrying it over would be a surprise.
  const handleRubricRowCategoryChange = useCallback(
    (rowId: string, tagId: string, newCategory: string) =>
      moveTagToRow(rowId, tagId, { category: newCategory }),
    [moveTagToRow],
  );

  const handleRubricRowScoreChange = useCallback(
    (rowId: string, tagId: string, category: string, newScore: number) =>
      moveTagToRow(rowId, tagId, { category, score: newScore }),
    [moveTagToRow],
  );

  const commitPendingTag = useCallback(
    (tag: HelperTagItem, category: string, score?: number) => {
      const existingRow = formData.find(
        r =>
          r.category === category &&
          sameBehaviourScore(r.score, score) &&
          (r.behaviors as unknown as HelperTagItem[]).length < 5,
      );
      let updatedFormData;
      if (existingRow) {
        updatedFormData = formData.map(r =>
          r.id === existingRow.id
            ? { ...r, behaviors: [...(r.behaviors as unknown as HelperTagItem[]), tag] }
            : r,
        );
      } else {
        updatedFormData = [
          ...formData.filter(r => (r.behaviors as unknown as HelperTagItem[]).length > 0),
          { ...createEmptyFormValue(), category, score, behaviors: [tag] },
        ];
      }
      formMethods.setValue(id, updatedFormData, { shouldDirty: true });
      setPendingRow(null);
    },
    [formData, formMethods, id],
  );

  const renderScoringRubric = () => (
    <>
      <div className="w-full border border-border-light rounded overflow-hidden">
        {/* Header */}
        <div
          className={`${grid} border-l-[3px] border-l-transparent bg-white border-b border-border-light`}
        >
          <div className="px-4 py-2.5 text-xs font-medium text-typography-600 tracking-wide flex items-center gap-1">
            Helper Behaviour Class
            {showStates && (
              <>
                <span aria-hidden>·</span>
                {en.countedBehaviours.rubricColumn}
                <Tooltip label={en.countedBehaviours.rubricTooltip} align="top">
                  <button type="button" className="cursor-pointer inline-flex items-center">
                    <TooltipIcon />
                  </button>
                </Tooltip>
              </>
            )}
          </div>
          <div className="px-4 py-2.5 text-xs font-medium text-typography-600 tracking-wide border-l border-border-light">
            Category
          </div>
          <div className="px-4 py-2.5 text-xs font-medium text-typography-600 tracking-wide border-l border-border-light">
            Score
          </div>
          <div />
        </div>

        {/* Rows */}
        {rubricRows.length === 0 ? (
          <div className="px-4 py-6 text-sm text-typography-500 text-center">
            No behaviour classes added yet.
          </div>
        ) : (
          rubricRows.map(({ rowId, tag, isShould, category, score }, i) => (
            <div
              // The tag id, not row+tag: changing a score moves the behaviour to a
              // different row, and a row-based key would remount (and un-focus) it.
              key={tag.id}
              className={`${grid} items-center border-b border-border-light last:border-b-0 border-l-[3px] ${rubricAccent(isShould)} ${i % 2 === 0 ? "bg-white" : "bg-background-secondary/40"} group`}
            >
              <div className="px-4 py-2.5 text-sm text-typography-900 min-w-0">
                {tag.name}
                {showStates &&
                  (() => {
                    const countedIn = statesCountingBehaviour(watchedStates, tag.id);
                    const selected = stateOptions.filter(option => countedIn.includes(option.id));
                    const summary =
                      selected.length === stateOptions.length
                        ? en.countedBehaviours.allStates
                        : selected.length === 0
                          ? en.countedBehaviours.noStates
                          : selected.map(option => option.label).join(", ");
                    return (
                      <div
                        className="mt-1.5 flex items-center gap-2 min-w-0"
                        data-testid={`rubric-states-${tag.id}`}
                        title={summary}
                      >
                        <span className="text-xs text-typography-600 shrink-0">
                          {en.countedBehaviours.rubricColumn}
                        </span>
                        <div className="min-w-0 flex-1">
                          <FilterableMultiSelect
                            id={`rubric-states-${rowId}-${tag.id}`}
                            titleText=""
                            aria-label={`States where ${tag.name} counts`}
                            placeholder={summary}
                            items={stateOptions}
                            itemToString={(item: StateOption | null) => item?.label ?? ""}
                            // The ladder's order (Rupture … Ready to end), not alphabetical.
                            sortItems={(items: StateOption[]) => items}
                            initialSelectedItems={selected}
                            selectedItems={selected}
                            onChange={({
                              selectedItems,
                            }: {
                              selectedItems: StateOption[] | null;
                            }) =>
                              handleBehaviourStatesChange(
                                tag.id,
                                tag.name,
                                (selectedItems ?? []).map(item => item.id),
                              )
                            }
                          />
                        </div>
                      </div>
                    );
                  })()}
              </div>
              <div className="px-3 py-2 border-l border-border-light">
                <Select
                  id={`rubric-category-${rowId}-${tag.id}`}
                  labelText="Category"
                  hideLabel
                  value={isShould ? "SHOULD_DO" : "SHOULD_NOT_DO"}
                  onChange={e => handleRubricRowCategoryChange(rowId, tag.id, e.target.value)}
                  className={`w-full ${rubricSelectTone(isShould)}`}
                >
                  {BEHAVIOURS_INSTRUCTION_CATEGORIES.map(opt => (
                    <SelectItem key={opt.value} value={opt.value} text={opt.label} />
                  ))}
                </Select>
              </div>
              <div className="px-3 py-2 border-l border-border-light">
                <BehaviourScoreInput
                  category={category}
                  score={score}
                  ariaLabel={`Score for ${tag.name}`}
                  onCommit={next => handleRubricRowScoreChange(rowId, tag.id, category ?? "", next)}
                />
              </div>
              <div className="flex items-center justify-center">
                <div className="opacity-100 md:opacity-0 md:group-hover:opacity-100 md:group-focus-within:opacity-100 transition-opacity">
                  <DsButton
                    variant="ghost"
                    size="sm"
                    iconOnly
                    onClick={() => handleRemoveBehaviourFromRow(rowId, tag.id)}
                    aria-label={en.common.delete}
                    icon={<Close className="w-3.5 h-3.5" />}
                  />
                </div>
              </div>
            </div>
          ))
        )}

        {/* Pending new row */}
        {pendingRow && (
          <div
            className={`${grid} items-center border-t border-border-light border-l-[3px] ${rubricAccent(pendingRow.category === "SHOULD_DO")} bg-white`}
          >
            <div className="px-4 py-2">
              <HelperTag
                tags={[]}
                maxTags={1}
                updateTags={tags => {
                  if (tags.length === 1) {
                    commitPendingTag(
                      tags[0] as HelperTagItem,
                      pendingRow.category,
                      pendingRow.score,
                    );
                  }
                }}
              />
            </div>
            <div className="px-3 py-2 border-l border-border-light">
              <Select
                id="rubric-pending-category"
                labelText="Category"
                hideLabel
                value={pendingRow.category}
                onChange={e =>
                  setPendingRow(prev =>
                    prev ? { ...prev, category: e.target.value, score: undefined } : null,
                  )
                }
                className={`w-full ${rubricSelectTone(pendingRow.category === "SHOULD_DO")}`}
              >
                {BEHAVIOURS_INSTRUCTION_CATEGORIES.map(opt => (
                  <SelectItem key={opt.value} value={opt.value} text={opt.label} />
                ))}
              </Select>
            </div>
            <div className="px-3 py-2 border-l border-border-light">
              <BehaviourScoreInput
                category={pendingRow.category}
                score={pendingRow.score}
                ariaLabel="Score for the new behaviour"
                onCommit={next => setPendingRow(prev => (prev ? { ...prev, score: next } : null))}
              />
            </div>
            <div />
          </div>
        )}
      </div>
      <div className="self-start mt-2 px-3 py-2">
        <DsButton variant="link" size="sm" onClick={() => setPendingRow({ category: "SHOULD_DO" })}>
          + {en.simulation.newRow}
        </DsButton>
      </div>
    </>
  );

  const tableFooter = (
    <div className="self-start mt-2 px-3 py-2">
      <DsButton variant="link" size="sm" onClick={handleAddRow}>
        + {en.simulation.newRow}
      </DsButton>
    </div>
  );

  const tableStyle = { paddingBottom: "10px" };

  const handleSelectionChange = useCallback((selectedRows: any[]) => {
    setSelectedRows(selectedRows.map(row => row.id.value));
  }, []);

  return (
    <div className="flex flex-col gap-2 w-full overflow-x-auto">
      <div className="text-base text-typography-900 font-primary flex gap-1 justify-between items-center min-h-10">
        <div className="flex gap-1 items-center">
          {/*
            For variants that use the new score-bounded states model
            (`{state_x_guidelines}`), this section's purpose collapses to
            "score the counselor" — the per-state coaching grid is
            already hidden by `showLegacyStateColumns`. Relabel the
            header to match the new purpose so authors aren't confused
            by "Behaviour Instructions" when no behaviour-driven
            coaching reaches the agent.
          */}
          {showLegacyStateColumns
            ? en.simulation.behavioursInstruction
            : en.simulation.scoringRubric}
          {isMandatory && <span className="text-destructive-500">*</span>}
        </div>
        <div className="flex gap-2 items-center">
          {selectedRows.length > 0 && (
            <Button
              variant={ButtonVariant.SECONDARY}
              onClick={handleDeleteSelectedRows}
              className="!h-[30px]"
            >
              <Trash />
              {en.common.delete}
            </Button>
          )}
        </div>
      </div>
      {showLegacyStateColumns ? (
        <NotionTable
          tableData={tableData}
          tableFooter={tableFooter}
          onRowChange={handleRowChange}
          tableStyle={tableStyle}
          onSelectionChange={handleSelectionChange}
          autoHeight
          fillWidth
        />
      ) : (
        renderScoringRubric()
      )}
    </div>
  );
};
