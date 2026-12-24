import { FC } from "react";

import { Controller, useFieldArray, useFormContext } from "react-hook-form";

import { Button, Input } from "@ally-ui-mono/design-system";
import { Plus, TooltipIcon, Trash } from "@assets";
import { Tooltip } from "@components/design-system-v2/adapters/Controls";
import { TrackFormValues } from "@types";

import { QuestionPath } from "../../../trackFormUtils";

interface OrderingEditorProps {
  questionPath: QuestionPath;
}

const newItemId = () => crypto.randomUUID();

/**
 * Ordering question editor. The authored row order IS the correct order;
 * `serializeTrackForm` derives `correctOrder` from `items` on save, so no
 * separate answer key is edited here.
 */
export const OrderingEditor: FC<OrderingEditorProps> = ({ questionPath }) => {
  const { control } = useFormContext<TrackFormValues>();

  const { fields, append, remove, move } = useFieldArray({
    control,
    name: `${questionPath}.items` as `sections.0.items.0.quiz.questions.0.items`,
    keyName: "fieldId",
  });

  return (
    <div className="flex flex-col gap-2">
      <span className="inline-flex items-center gap-1">
        <label className="text-sm font-medium text-typography-800">
          Items (drag order = correct order)
        </label>
        <Tooltip
          label="The order you arrange these in becomes the answer key — there's no separate step to mark the correct order. Use the Up/Down buttons to reorder."
          align="top"
        >
          <span className="inline-flex items-center">
            <Button
              variant="ghost"
              size="sm"
              iconOnly
              icon={<TooltipIcon />}
              aria-label="More information"
            />
          </span>
        </Tooltip>
      </span>
      {fields.map((field, itemIndex) => (
        <div key={field.fieldId} className="flex items-center gap-2">
          <span className="w-6 text-center text-sm text-typography-500">{itemIndex + 1}</span>
          <Controller
            control={control}
            name={
              `${questionPath}.items.${itemIndex}.text` as `sections.0.items.0.quiz.questions.0.items.0.text`
            }
            render={({ field: textField }) => (
              <Input {...textField} placeholder={`Item ${itemIndex + 1}`} />
            )}
          />
          <Button
            variant="ghost"
            size="sm"
            onClick={() => move(itemIndex, itemIndex - 1)}
            disabled={itemIndex === 0}
          >
            Up
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => move(itemIndex, itemIndex + 1)}
            disabled={itemIndex === fields.length - 1}
          >
            Down
          </Button>
          {fields.length > 2 && (
            <Button
              variant="ghost"
              size="sm"
              iconOnly
              icon={<Trash className="w-4 h-4" />}
              onClick={() => remove(itemIndex)}
              aria-label="Remove"
            />
          )}
        </div>
      ))}
      <div>
        <Button
          variant="link"
          onClick={() => append({ id: newItemId(), text: "" })}
          icon={<Plus className="w-4 h-4" />}
        >
          Add item
        </Button>
      </div>
    </div>
  );
};
