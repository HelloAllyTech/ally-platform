import { FC } from "react";

import { Controller, useFieldArray, useFormContext, useWatch } from "react-hook-form";

import { Button, Checkbox, Input, RadioGroup } from "@ally-ui-mono/design-system";
import { Plus, TooltipIcon, Trash } from "@assets";
import { Tooltip } from "@components/design-system-v2/adapters/Controls";
import { MAX_MCQ_OPTIONS, MIN_MCQ_OPTIONS } from "@constants";
import { TrackFormValues } from "@types";

import { QuestionPath } from "../../../trackFormUtils";

interface McqEditorProps {
  /** Absolute RHF path to the question node. */
  questionPath: QuestionPath;
  multi: boolean;
  /** Ungraded (`isGraded: false`) makes marking a correct option optional. */
  graded?: boolean;
}

const newOptionId = () => crypto.randomUUID();

export const McqEditor: FC<McqEditorProps> = ({ questionPath, multi, graded = true }) => {
  const { control, setValue } = useFormContext<TrackFormValues>();

  const { fields, append, remove } = useFieldArray({
    control,
    name: `${questionPath}.options` as `sections.0.items.0.quiz.questions.0.options`,
    keyName: "fieldId",
  });

  const options = useWatch({
    control,
    name: `${questionPath}.options` as `sections.0.items.0.quiz.questions.0.options`,
  });
  const correctOptionIds = (useWatch({
    control,
    name: `${questionPath}.correctOptionIds` as `sections.0.items.0.quiz.questions.0.correctOptionIds`,
  }) ?? []) as string[];

  const correctName =
    `${questionPath}.correctOptionIds` as `sections.0.items.0.quiz.questions.0.correctOptionIds`;

  const toggleCorrect = (optionId: string) => {
    if (multi) {
      const next = correctOptionIds.includes(optionId)
        ? correctOptionIds.filter(id => id !== optionId)
        : [...correctOptionIds, optionId];
      setValue(correctName, next, { shouldDirty: true });
    } else {
      setValue(correctName, [optionId], { shouldDirty: true });
    }
  };

  const canAdd = fields.length < MAX_MCQ_OPTIONS;
  const canRemove = fields.length > MIN_MCQ_OPTIONS;

  return (
    <div className="flex flex-col gap-2">
      <span className="inline-flex items-center gap-1">
        <label className="text-sm font-medium text-typography-800">
          Options ({fields.length}/{MAX_MCQ_OPTIONS}) —{" "}
          {multi ? "check all correct answers" : "select the one correct answer"}
          {graded ? "" : " (optional)"}
        </label>
        <Tooltip
          label="Whether learners can pick one answer or several is set when you add the question and can't be changed afterward — delete and re-add it to switch."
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
      {fields.map((field, optionIndex) => {
        const optionId = options?.[optionIndex]?.id;
        const isCorrect = optionId ? correctOptionIds.includes(optionId) : false;
        return (
          <div key={field.fieldId} className="flex items-center gap-2">
            {multi ? (
              <Checkbox
                label={<span className="sr-only">Mark correct</span>}
                checked={isCorrect}
                onCheckedChange={() => optionId && toggleCorrect(optionId)}
              />
            ) : (
              <RadioGroup
                label="Mark correct"
                value={isCorrect ? "correct" : ""}
                onValueChange={() => optionId && toggleCorrect(optionId)}
                options={[
                  { value: "correct", label: <span className="sr-only">Mark correct</span> },
                ]}
              />
            )}
            <Controller
              control={control}
              name={
                `${questionPath}.options.${optionIndex}.text` as `sections.0.items.0.quiz.questions.0.options.0.text`
              }
              render={({ field: textField }) => (
                <Input {...textField} placeholder={`Option ${optionIndex + 1}`} />
              )}
            />
            {canRemove && (
              <Button
                variant="ghost"
                size="sm"
                iconOnly
                icon={<Trash className="w-4 h-4" />}
                onClick={() => remove(optionIndex)}
                aria-label="Remove"
              />
            )}
          </div>
        );
      })}
      <div>
        <Button
          variant="link"
          onClick={() => append({ id: newOptionId(), text: "" })}
          disabled={!canAdd}
          icon={<Plus className="w-4 h-4" />}
        >
          Add option
        </Button>
      </div>
    </div>
  );
};
