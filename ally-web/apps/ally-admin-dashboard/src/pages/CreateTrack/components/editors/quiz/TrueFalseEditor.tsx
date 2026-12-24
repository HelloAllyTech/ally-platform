import { FC } from "react";

import { Controller, useFormContext } from "react-hook-form";

import { RadioGroup } from "@ally-ui-mono/design-system";
import { TrackFormValues } from "@types";

import { QuestionPath } from "../../../trackFormUtils";

interface TrueFalseEditorProps {
  questionPath: QuestionPath;
  /** Ungraded (`isGraded: false`) makes picking a correct answer optional. */
  graded?: boolean;
}

export const TrueFalseEditor: FC<TrueFalseEditorProps> = ({ questionPath, graded = true }) => {
  const { control } = useFormContext<TrackFormValues>();
  const name =
    `${questionPath}.correctAnswer` as `sections.0.items.0.quiz.questions.0.correctAnswer`;

  return (
    <div className="flex flex-col gap-2">
      <span className="text-sm font-medium text-typography-800">
        Correct answer{graded ? "" : " (optional)"}
      </span>
      <Controller
        control={control}
        name={name}
        render={({ field }) => (
          <RadioGroup
            label="Correct answer"
            value={field.value === true ? "true" : field.value === false ? "false" : ""}
            onValueChange={value => field.onChange(value === "true")}
            options={[
              { value: "true", label: "True" },
              { value: "false", label: "False" },
            ]}
          />
        )}
      />
    </div>
  );
};
