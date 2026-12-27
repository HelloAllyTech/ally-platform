import { useState } from "react";

import { Controller } from "react-hook-form";
import { toast } from "sonner";

import {
  Button,
  Input,
  Select,
  Textarea,
  Tooltip,
  TooltipProvider,
} from "@ally-ui-mono/design-system";
import { Close, Delete, Plus } from "@assets";
import { en, ENHANCE_TYPE } from "@constants";
import { useIsPlaceholderUsed } from "@hooks";

import { EnhanceButton } from "../enhance-button";
import { ladderOrder, stateLabel } from "./memoryLocks";

import type { SimulationStateFormValue } from "../states-editor/types";

/** Radix Select cannot take an empty item value, so "always unlocked" (null) uses this stand-in. */
const ALWAYS_UNLOCKED = "__always__";

/**
 * How many knowledge documents to generate when the form is empty and the
 * user clicks Generate. Chosen to match the typical authored set (see
 * studio screenshots: 5 docs across themes — relational, interior life,
 * life context). Users can adjust the count by clicking + Add before
 * generating; the LLM produces exactly the current count.
 */

interface KnowledgeSourceItem {
  id: string;
  title: string;
  content: string;
  /** Memory lock: hidden from the character until this state. See memoryLocks.ts. */
  unlocksFromStateId?: string | null;
}

interface KnowledgeSourceProps {
  id: string;
  formMethods: any;
  isMandatory?: boolean;
  label?: string;
}

const MAX_CONTENT_LENGTH = 2500;

export const KnowledgeSource: React.FC<KnowledgeSourceProps> = ({
  id,
  formMethods,
  isMandatory = false,
  label = en.knowledgeSource.label,
}) => {
  const [activeTabIndex, setActiveTabIndex] = useState(0);
  const [searchTerm, setSearchTerm] = useState("");

  const {
    control,
    setValue,
    getValues,
    formState: { errors },
  } = formMethods;

  const knowledgeSources = getValues(id) || [];

  // Memory locks key off the simulation's states, so the picker shows only
  // when the States editor does — or when a source already carries a lock, so
  // a trainer who switched prompts can still see and clear it.
  const selectedPromptCode = formMethods.watch("selectedMainPromptCode") as string | undefined;
  const { isUsed: promptUsesStates } = useIsPlaceholderUsed(
    selectedPromptCode,
    "state_x_guidelines",
  );
  const ladder = ladderOrder(
    ((formMethods.watch("states") as SimulationStateFormValue[] | undefined) ?? []).filter(
      state => !!state?.id,
    ),
  );

  const filteredSources = knowledgeSources.filter((item: KnowledgeSourceItem) =>
    item.title.toLowerCase().includes(searchTerm.toLowerCase()),
  );
  const activeTab = knowledgeSources[activeTabIndex];

  const handleAddTab = () => {
    if (activeTab && (activeTab.title.trim() === "" || activeTab.content.trim() === "")) {
      toast.error(en.knowledgeSource.titleAndContentRequired);
      return;
    }
    const newTab: KnowledgeSourceItem = {
      id: crypto.randomUUID(),
      title: "",
      content: "",
    };
    const updatedSources = [newTab, ...knowledgeSources];
    setValue(id, updatedSources);
    setActiveTabIndex(0);
  };

  const handleRemoveTab = (event: React.MouseEvent<HTMLButtonElement>, tabId: string) => {
    event.stopPropagation();

    const removedIndex = knowledgeSources.findIndex(
      (item: KnowledgeSourceItem) => item.id === tabId,
    );
    const updatedSources = knowledgeSources.filter(
      (item: KnowledgeSourceItem) => item.id !== tabId,
    );
    setValue(id, updatedSources);

    if (removedIndex === activeTabIndex) {
      setActiveTabIndex(Math.max(0, activeTabIndex - 1));
    } else if (removedIndex < activeTabIndex) {
      setActiveTabIndex(activeTabIndex - 1);
    }

    setSearchTerm("");
  };

  const handleUpdateTab = (
    index: number,
    field: "title" | "content" | "unlocksFromStateId",
    value: string | null,
  ) => {
    const updatedSources = [...knowledgeSources];
    updatedSources[index] = {
      ...updatedSources[index],
      [field]: value,
    };
    setValue(id, updatedSources);
  };

  const handleDeleteAllContent = () => {
    handleUpdateTab(activeTabIndex, "title", "");
    handleUpdateTab(activeTabIndex, "content", "");
  };

  const handleContentChange = (event: React.ChangeEvent<HTMLTextAreaElement>) => {
    const value = event.target.value;

    handleUpdateTab(activeTabIndex, "content", value);
  };

  // ------------------------------------------------------------------------

  const renderKnowledgeSources = () => {
    return (
      <div className="w-full md:w-[35%] md:min-w-[150px] md:max-w-[280px] max-h-[220px] md:max-h-none shrink-0 overflow-hidden border-b md:border-b-0 md:border-r border-border-light flex flex-col">
        <div className="p-4 border-b border-border-light">
          <div className="flex items-center justify-between gap-2 mb-3">
            <span className="text-typography-900 text-md">
              Documents ({knowledgeSources.length})
            </span>
            <TooltipProvider>
              <Tooltip label={en.knowledgeSource.addNewTab}>
                <Button
                  variant="secondary"
                  size="sm"
                  iconOnly
                  onClick={handleAddTab}
                  aria-label={en.knowledgeSource.addNewTab}
                  icon={<Plus className="w-4 h-4" />}
                />
              </Tooltip>
            </TooltipProvider>
          </div>

          {/* Search Input */}
          <Input
            type="text"
            value={searchTerm}
            onChange={e => setSearchTerm(e.target.value)}
            placeholder={en.knowledgeSource.search}
            aria-label={en.knowledgeSource.search}
          />
        </div>

        {/* Tab List - Vertical */}
        <div className="flex-1 min-w-0 overflow-y-auto custom-scrollbar overflow-x-hidden">
          {filteredSources.map((item: KnowledgeSourceItem) => {
            const actualIndex = knowledgeSources.findIndex(
              (source: KnowledgeSourceItem) => source.id === item.id,
            );
            return (
              <div key={item.id} className="relative group">
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => setActiveTabIndex(actualIndex)}
                  onKeyDown={e => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      setActiveTabIndex(actualIndex);
                    }
                  }}
                  className={`w-full min-w-0 px-4 py-3 text-left flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                    activeTabIndex === actualIndex
                      ? "bg-background-secondary text-typography-900"
                      : "text-typography-700 hover:bg-background-tertiary"
                  }`}
                >
                  <span className="text-base truncate pr-2 min-w-0 flex-1">
                    {item.title || "Untitled"}
                  </span>
                  {item.unlocksFromStateId && (
                    <span className="flex-shrink-0 rounded-full bg-background-tertiary px-2 py-0.5 text-xs text-typography-600">
                      {en.knowledgeSource.lockedBadge}
                    </span>
                  )}

                  <span className="flex-shrink-0 opacity-100 md:opacity-0 md:group-hover:opacity-100 md:group-focus-within:opacity-100 transition-opacity">
                    <TooltipProvider>
                      <Tooltip label={en.knowledgeSource.remove}>
                        <Button
                          variant="ghost"
                          size="sm"
                          iconOnly
                          onClick={event => handleRemoveTab(event, item.id)}
                          aria-label={en.knowledgeSource.remove}
                          icon={<Close className="w-4 h-4" />}
                        />
                      </Tooltip>
                    </TooltipProvider>
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  const renderCreateKnowledgeSource = () => {
    return (
      <div className="flex-1 min-w-0 h-[360px] md:h-full p-3 overflow-hidden">
        {activeTab ? (
          <div className="flex flex-col gap-1 h-full min-h-0">
            <div className="flex-shrink-0 min-w-0 overflow-hidden">
              <Input
                type="text"
                value={activeTab.title}
                onChange={e => handleUpdateTab(activeTabIndex, "title", e.target.value)}
                placeholder={en.knowledgeSource.title}
              />
            </div>

            {(promptUsesStates || activeTab.unlocksFromStateId) && (
              <div className="flex-shrink-0 flex flex-col gap-1 px-1 pb-1">
                <div className="flex items-center gap-2 text-sm text-typography-700">
                  {en.knowledgeSource.unlocksAt}
                  <Select
                    aria-label={en.knowledgeSource.unlocksAt}
                    value={activeTab.unlocksFromStateId ?? ALWAYS_UNLOCKED}
                    onValueChange={value =>
                      handleUpdateTab(
                        activeTabIndex,
                        "unlocksFromStateId",
                        value === ALWAYS_UNLOCKED ? null : value,
                      )
                    }
                    options={[
                      { value: ALWAYS_UNLOCKED, label: en.knowledgeSource.unlocksAtAlways },
                      ...ladder.map((state, index) => ({
                        value: state.id,
                        label: stateLabel(state, index),
                      })),
                    ]}
                  />
                </div>
                {activeTab.unlocksFromStateId && (
                  <p className="text-xs text-typography-500">{en.knowledgeSource.lockedHint}</p>
                )}
              </div>
            )}

            <div className="flex-1 min-h-0 flex flex-col">
              <Textarea
                id="knowledge-source-content"
                aria-label={en.knowledgeSource.content}
                maxLength={MAX_CONTENT_LENGTH}
                value={activeTab.content}
                onChange={handleContentChange}
                placeholder={en.knowledgeSource.content}
                rows={12}
              />

              {/* Character Count and Delete Button */}
              <div className="flex-shrink-0 flex items-center justify-end gap-3 pt-1">
                <span className="text-typography-500 text-sm">
                  {activeTab.content.length}/{MAX_CONTENT_LENGTH}
                </span>
                <TooltipProvider>
                  <Tooltip label={en.knowledgeSource.deleteContent}>
                    <Button
                      variant="ghost"
                      size="sm"
                      iconOnly
                      onClick={handleDeleteAllContent}
                      aria-label={en.knowledgeSource.deleteContent}
                      icon={<Delete className="w-4 h-4" />}
                    />
                  </Tooltip>
                </TooltipProvider>
              </div>
            </div>
          </div>
        ) : (
          <div className="flex items-center justify-center h-full">
            <p className="text-typography-600 text-sm">
              {en.knowledgeSource.selectTabToViewContent}
            </p>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex justify-between items-center">
        <label className="text-typography-900 text-base flex items-center gap-2">
          {label} {isMandatory && <span className="text-destructive-500">*</span>}
        </label>
        {activeTab && (
          <EnhanceButton
            enhanceType={ENHANCE_TYPE.KNOWLEDGE_SOURCES}
            label={en.knowledgeSource.label}
            currentValue={activeTab.content}
            onApply={improved => handleUpdateTab(activeTabIndex, "content", improved)}
          />
        )}
      </div>

      <Controller
        name={id}
        control={control}
        defaultValue={knowledgeSources}
        rules={{ required: isMandatory ? `${label} is required` : false }}
        render={() => (
          <div className="bg-white border border-border-light rounded-sm-">
            {/* Below md the document list stacks above the editor. */}
            <div className="flex flex-col md:flex-row w-full min-w-0 gap-0 md:h-[360px] overflow-hidden">
              {renderKnowledgeSources()}
              {renderCreateKnowledgeSource()}
            </div>
          </div>
        )}
      />

      {errors && errors[id] && (
        <p className="text-destructive-500 text-sm mt-1">{errors[id]?.message}</p>
      )}
    </div>
  );
};
