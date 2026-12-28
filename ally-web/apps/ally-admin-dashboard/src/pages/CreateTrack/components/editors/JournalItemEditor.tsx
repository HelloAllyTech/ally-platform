import { FC } from "react";

import { Controller, useFieldArray, useFormContext, useWatch } from "react-hook-form";

import { Button, Input } from "@ally-ui-mono/design-system";
import { htmlToPlainText, escapeHtml } from "@ally-ui-mono/ui-shared";
import { Plus, Trash } from "@assets";
import { ToggleSwitch } from "@components";
import { RichTextEditor } from "@components/rich-text-editor";
import { MAX_JOURNAL_PROMPTS, MIN_JOURNAL_PROMPTS } from "@constants";
import { TrackFormValues, TrackItemType } from "@types";

import { ItemEditorFrame } from "./ItemEditorFrame";

interface JournalItemEditorProps {
  sectionIndex: number;
  itemIndex: number;
  onDelete: () => void;
}

const newPromptId = () => crypto.randomUUID();

export const JournalItemEditor: FC<JournalItemEditorProps> = ({
  sectionIndex,
  itemIndex,
  onDelete,
}) => {
  const { control, setValue } = useFormContext<TrackFormValues>();
  const base = `sections.${sectionIndex}.items.${itemIndex}` as const;

  const { fields, append, remove, move } = useFieldArray({
    control,
    name: `${base}.journal.prompts`,
    keyName: "fieldId",
  });

  const prompts = useWatch({ control, name: `${base}.journal.prompts` }) || [];

  const canAdd = fields.length < MAX_JOURNAL_PROMPTS;
  const canRemove = fields.length > MIN_JOURNAL_PROMPTS;

  return (
    <ItemEditorFrame
      sectionIndex={sectionIndex}
      itemIndex={itemIndex}
      type={TrackItemType.JOURNAL}
      onDelete={onDelete}
    >
      <div className="flex flex-col gap-4">
        <label className="text-sm font-medium text-typography-800">
          Reflection prompts ({fields.length}/{MAX_JOURNAL_PROMPTS})
        </label>

        {fields.map((field, promptIndex) => {
          const promptBase = `${base}.journal.prompts.${promptIndex}` as const;
          return (
            <div
              key={field.fieldId}
              className="border border-border-light rounded-md p-3 flex flex-col gap-3"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-typography-600">
                  Prompt {promptIndex + 1}
                </span>
                <div className="flex items-center gap-2">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => move(promptIndex, promptIndex - 1)}
                    disabled={promptIndex === 0}
                  >
                    Up
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => move(promptIndex, promptIndex + 1)}
                    disabled={promptIndex === fields.length - 1}
                  >
                    Down
                  </Button>
                  {canRemove && (
                    <Button
                      variant="ghost"
                      size="sm"
                      iconOnly
                      icon={<Trash className="w-4 h-4" />}
                      onClick={() => remove(promptIndex)}
                      aria-label="Remove"
                    />
                  )}
                </div>
              </div>

              <Controller
                control={control}
                name={`${promptBase}.promptHtml`}
                render={({ field: promptField }) => (
                  <RichTextEditor
                    value={
                      promptField.value && promptField.value.length > 0
                        ? promptField.value
                        : (prompts[promptIndex]?.prompt ?? "")
                            .split("\n")
                            .map(line => `<p>${escapeHtml(line)}</p>`)
                            .join("")
                    }
                    onChange={html => {
                      promptField.onChange(html);
                      setValue(`${promptBase}.prompt`, htmlToPlainText(html), {
                        shouldDirty: true,
                      });
                    }}
                    placeholder="What should the learner reflect on?"
                    className="w-full"
                  />
                )}
              />

              <Controller
                control={control}
                name={`${promptBase}.placeholder`}
                render={({ field: placeholderField }) => (
                  <Input
                    {...placeholderField}
                    value={placeholderField.value ?? ""}
                    placeholder="Placeholder text (optional)"
                  />
                )}
              />

              <Controller
                control={control}
                name={`${promptBase}.required`}
                render={({ field: requiredField }) => (
                  <label className="flex items-center gap-2 text-sm text-typography-700">
                    <ToggleSwitch
                      enabled={requiredField.value ?? false}
                      onChange={requiredField.onChange}
                    />
                    Required
                  </label>
                )}
              />
            </div>
          );
        })}

        <div className="w-fit">
          <Button
            variant="link"
            size="sm"
            icon={<Plus className="w-4 h-4" />}
            onClick={() =>
              append({ id: newPromptId(), prompt: "", required: true, placeholder: "" })
            }
            disabled={!canAdd}
          >
            Add prompt
          </Button>
        </div>
      </div>
    </ItemEditorFrame>
  );
};
