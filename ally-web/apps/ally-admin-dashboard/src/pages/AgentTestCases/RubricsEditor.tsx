import { FC } from "react";

import { Button, Input, Textarea } from "@ally-ui-mono/design-system";
import { AddItemButton, FormLabel } from "@components";
import { AgentTestCaseRubric } from "@types";

interface RubricsEditorProps {
  rubrics: AgentTestCaseRubric[];
  onChange: (rubrics: AgentTestCaseRubric[]) => void;
}

const EMPTY_RUBRIC: AgentTestCaseRubric = { criteria: "", scoringInstructions: "" };

/** Repeatable {criteria, scoringInstructions} rows for a full-session test case. */
export const RubricsEditor: FC<RubricsEditorProps> = ({ rubrics, onChange }) => {
  const updateRow = (index: number, patch: Partial<AgentTestCaseRubric>) =>
    onChange(rubrics.map((row, i) => (i === index ? { ...row, ...patch } : row)));

  const removeRow = (index: number) => onChange(rubrics.filter((_, i) => i !== index));

  const addRow = () => onChange([...rubrics, { ...EMPTY_RUBRIC }]);

  return (
    <div className="flex flex-col gap-3">
      <FormLabel>Rubrics</FormLabel>
      {rubrics.length === 0 ? (
        <p className="text-sm text-typography-600">
          No rubrics yet. Add a row to define what the agent is scored on.
        </p>
      ) : (
        rubrics.map((row, index) => (
          <div
            key={index}
            className="rounded border border-border-light bg-white p-3 flex flex-col gap-2"
          >
            <div className="flex items-center justify-between">
              <span className="text-sm font-medium text-typography-700">Rubric {index + 1}</span>
              <Button variant="danger" size="sm" onClick={() => removeRow(index)}>
                Remove
              </Button>
            </div>

            <div className="flex flex-col gap-1">
              <label htmlFor={`rubric-criteria-${index}`} className="text-xs text-typography-600">
                Criteria
              </label>
              <Input
                id={`rubric-criteria-${index}`}
                type="text"
                value={row.criteria}
                onChange={e => updateRow(index, { criteria: e.target.value })}
                placeholder="What is being evaluated?"
              />
            </div>

            <div className="flex flex-col gap-1">
              <label htmlFor={`rubric-scoring-${index}`} className="text-xs text-typography-600">
                Scoring instructions
              </label>
              <Textarea
                id={`rubric-scoring-${index}`}
                autoGrow
                rows={3}
                maxRows={10}
                value={row.scoringInstructions}
                onChange={e => updateRow(index, { scoringInstructions: e.target.value })}
                placeholder="How should this criteria be scored?"
              />
            </div>
          </div>
        ))
      )}
      <AddItemButton onClick={addRow} label="Add rubric" />
    </div>
  );
};
