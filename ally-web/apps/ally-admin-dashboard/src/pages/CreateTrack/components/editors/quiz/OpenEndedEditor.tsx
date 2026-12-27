import { FC } from "react";

import { Controller, useFieldArray, useFormContext } from "react-hook-form";

import { Button, Input, Textarea, Tooltip, TooltipProvider } from "@ally-ui-mono/design-system";
import { Plus, TooltipIcon, Trash } from "@assets";
import { TrackFormValues } from "@types";

import { QuestionPath } from "../../../trackFormUtils";

interface OpenEndedEditorProps {
  // `open_ended` is never authored as an interjection (excluded from the
  // type picker there), but `renderTypeBody`'s single signature is shared
  // across both call sites, so this prop takes the same union as its
  // siblings.
  questionPath: QuestionPath;
  /**
   * Ungraded (`isGraded: false`) skips LLM grading entirely, so the rubric
   * below is unused — kept in form state but called out rather than hidden,
   * in case the trainer flips Graded back on later.
   */
  graded?: boolean;
}

export const OpenEndedEditor: FC<OpenEndedEditorProps> = ({ questionPath, graded = true }) => {
  const { control } = useFormContext<TrackFormValues>();

  const { fields, append, remove } = useFieldArray({
    control,
    name: `${questionPath}.rubric.criteria` as `sections.0.items.0.quiz.questions.0.rubric.criteria`,
    keyName: "fieldId",
  });

  return (
    <div className="flex flex-col gap-4">
      {!graded && (
        <p className="text-xs text-typography-600 bg-secondary-50 border border-border-light rounded-md px-3 py-2">
          This question is ungraded, so it skips LLM grading — the guidance and rubric below are not
          used.
        </p>
      )}
      <div className="flex flex-col gap-2">
        <label className="text-sm font-medium text-typography-800">
          Grading guidance{graded ? "" : " (optional)"}
        </label>
        <Controller
          control={control}
          name={
            `${questionPath}.rubric.guidance` as `sections.0.items.0.quiz.questions.0.rubric.guidance`
          }
          render={({ field }) => (
            <Textarea
              id="open-ended-grading-guidance"
              aria-label="Grading guidance"
              {...field}
              value={field.value ?? ""}
              rows={3}
              placeholder="How should this answer be graded?"
            />
          )}
        />
      </div>

      <div className="flex items-center gap-3">
        <span className="inline-flex items-center gap-1">
          <label className="text-sm font-medium text-typography-800">Max score</label>
          <TooltipProvider>
            <Tooltip label="The highest score a grader (or AI grading) can award for this question.">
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
          </TooltipProvider>
        </span>
        <Controller
          control={control}
          name={
            `${questionPath}.rubric.maxScore` as `sections.0.items.0.quiz.questions.0.rubric.maxScore`
          }
          render={({ field }) => (
            <div className="w-24">
              <Input
                type="number"
                min={1}
                aria-label="Max score"
                value={field.value ?? ""}
                onChange={event =>
                  field.onChange(event.target.value === "" ? undefined : Number(event.target.value))
                }
                onWheel={event => event.currentTarget.blur()}
              />
            </div>
          )}
        />
      </div>

      <div className="flex flex-col gap-2">
        <span className="inline-flex items-center gap-1">
          <label className="text-sm font-medium text-typography-800">
            Rubric criteria (optional)
          </label>
          <TooltipProvider>
            <Tooltip label="Each criterion's weight indicates its relative importance when scoring against the max score above.">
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
          </TooltipProvider>
        </span>
        {fields.map((field, index) => (
          <div key={field.fieldId} className="flex items-center gap-2">
            <Controller
              control={control}
              name={
                `${questionPath}.rubric.criteria.${index}.name` as `sections.0.items.0.quiz.questions.0.rubric.criteria.0.name`
              }
              render={({ field: nameField }) => (
                <Input {...nameField} value={nameField.value ?? ""} placeholder="Criterion name" />
              )}
            />
            <Controller
              control={control}
              name={
                `${questionPath}.rubric.criteria.${index}.weight` as `sections.0.items.0.quiz.questions.0.rubric.criteria.0.weight`
              }
              render={({ field: weightField }) => (
                <div className="w-24 shrink-0">
                  <Input
                    type="number"
                    min={0}
                    placeholder="Weight"
                    value={weightField.value ?? ""}
                    onChange={event =>
                      weightField.onChange(
                        event.target.value === "" ? undefined : Number(event.target.value),
                      )
                    }
                    onWheel={event => event.currentTarget.blur()}
                  />
                </div>
              )}
            />
            <Button
              variant="ghost"
              size="sm"
              iconOnly
              icon={<Trash className="w-4 h-4" />}
              onClick={() => remove(index)}
              aria-label="Remove"
            />
          </div>
        ))}
        <div>
          <Button
            variant="link"
            onClick={() => append({ name: "", weight: undefined })}
            icon={<Plus className="w-4 h-4" />}
          >
            Add criterion
          </Button>
        </div>
      </div>
    </div>
  );
};
