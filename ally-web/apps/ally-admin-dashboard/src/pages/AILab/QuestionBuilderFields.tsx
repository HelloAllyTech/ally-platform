import React, { useCallback, useState } from "react";

import { Delete } from "@icons";
import { toast } from "sonner";

import { Button as DsButton, Input, Select } from "@ally-ui-mono/design-system";
import { useGetQuestionSetsQuery, useLazyGetQuestionSetQuery } from "@api";
import { Button } from "@components";
import { ButtonVariant } from "@components/types";
import { en } from "@constants";
import { LabEvalQuestionType } from "@types";

export interface QuestionDraft {
  question: string;
  type: LabEvalQuestionType;
  scaleMax: number;
  /** Set when this row was imported from a Question Set (traceability only). */
  sourceQuestionSetId?: string;
}

export const NEW_QUESTION: QuestionDraft = { question: "", type: "RATING", scaleMax: 5 };
const SCALE_OPTIONS = [3, 5, 7, 10];

interface QuestionBuilderFieldsProps {
  questions: QuestionDraft[];
  onChange: (next: QuestionDraft[]) => void;
}

/**
 * Shared question-list builder used by both the single-run PublishRunDrawer
 * and the multi-run BulkPublishDrawer: an "import from a question set"
 * control (imported questions stay fully editable/removable) plus per-question
 * text/type/scale cards and an add-question action.
 */
export const QuestionBuilderFields: React.FC<QuestionBuilderFieldsProps> = ({
  questions,
  onChange,
}) => {
  // Published, non-archived question sets — importable into this draft.
  const { data: setsData } = useGetQuestionSetsQuery({
    publishedOnly: true,
    includeArchived: false,
  });
  const importableSets = setsData?.items ?? [];
  const [selectedSetId, setSelectedSetId] = useState("");
  const [fetchSet, { isFetching: isImporting }] = useLazyGetQuestionSetQuery();

  const handleImport = useCallback(async () => {
    if (!selectedSetId) return;
    try {
      const set = await fetchSet(selectedSetId).unwrap();
      const imported: QuestionDraft[] = (set.questions ?? []).map(q => ({
        question: q.question,
        type: q.type,
        scaleMax: q.scaleMax ?? 5,
        sourceQuestionSetId: set.id,
      }));
      const isPristineDefault =
        questions.length === 1 &&
        !questions[0].question.trim() &&
        !questions[0].sourceQuestionSetId;
      onChange(isPristineDefault ? imported : [...questions, ...imported]);
      toast.success(en.aiLab.questionSets.importedNote);
    } catch {
      toast.error(en.aiLab.questionSets.saveFailed);
    }
  }, [selectedSetId, fetchSet, questions, onChange]);

  const updateQuestion = useCallback(
    (index: number, patch: Partial<QuestionDraft>) => {
      onChange(questions.map((q, i) => (i === index ? { ...q, ...patch } : q)));
    },
    [questions, onChange],
  );

  const removeQuestion = useCallback(
    (index: number) => {
      onChange(questions.filter((_, i) => i !== index));
    },
    [questions, onChange],
  );

  return (
    <>
      <div className="border border-border-light rounded-md p-4 bg-background-secondary/30">
        <label className="text-sm font-medium text-typography-900">
          {en.aiLab.questionSets.importLabel}
        </label>
        {importableSets.length === 0 ? (
          <p className="text-sm text-typography-500 mt-2">{en.aiLab.questionSets.noSets}</p>
        ) : (
          <div className="flex gap-3 mt-2 items-end">
            <div className="flex-1">
              <Select
                id="question-builder-import-set"
                aria-label={en.aiLab.questionSets.importLabel}
                value={selectedSetId}
                onValueChange={setSelectedSetId}
                options={[
                  { value: "", label: en.aiLab.questionSets.importPlaceholder },
                  ...importableSets.map(set => ({
                    value: set.id,
                    label: `${set.name} (${en.aiLab.questionSets.questionCount(set.questionCount)})`,
                  })),
                ]}
              />
            </div>
            <Button
              variant={ButtonVariant.SECONDARY}
              onClick={handleImport}
              disabled={!selectedSetId || isImporting}
            >
              {en.aiLab.questionSets.importAction}
            </Button>
          </div>
        )}
      </div>

      {questions.map((question, index) => (
        <div
          key={index}
          className="border border-border-light rounded-md p-4 space-y-3 bg-background-secondary/30"
        >
          <div className="flex items-start justify-between gap-3">
            <label className="text-sm font-medium text-typography-900">
              {en.aiLab.publish.questionLabel} {index + 1}
              <span className="text-destructive-500 ml-1">*</span>
            </label>
            {questions.length > 1 && (
              <DsButton
                variant="ghost"
                size="sm"
                iconOnly
                icon={<Delete size={16} />}
                onClick={() => removeQuestion(index)}
                aria-label={en.aiLab.publish.remove}
                title={en.aiLab.publish.remove}
              />
            )}
          </div>
          <Input
            type="text"
            value={question.question}
            onChange={e => updateQuestion(index, { question: e.target.value })}
            placeholder={en.aiLab.publish.questionPlaceholder}
          />
          <div className="flex gap-4">
            <div className="flex flex-col gap-1 flex-1">
              <label className="text-xs text-typography-500">{en.aiLab.publish.typeLabel}</label>
              <Select
                id={`question-builder-type-${index}`}
                aria-label={en.aiLab.publish.typeLabel}
                value={question.type}
                onValueChange={value =>
                  updateQuestion(index, { type: value as LabEvalQuestionType })
                }
                options={[
                  { value: "RATING", label: en.aiLab.publish.typeRating },
                  { value: "YES_NO", label: en.aiLab.publish.typeYesNo },
                  { value: "TEXT", label: en.aiLab.publish.typeText },
                  { value: "DESCRIPTION", label: en.aiLab.publish.typeDescription },
                ]}
              />
            </div>
            {question.type === "RATING" && (
              <div className="flex flex-col gap-1 w-[160px]">
                <label className="text-xs text-typography-500">{en.aiLab.publish.scaleLabel}</label>
                <Select
                  id={`question-builder-scale-${index}`}
                  aria-label={en.aiLab.publish.scaleLabel}
                  value={String(question.scaleMax)}
                  onValueChange={value => updateQuestion(index, { scaleMax: Number(value) })}
                  options={SCALE_OPTIONS.map(max => ({
                    value: String(max),
                    label: en.aiLab.publish.scaleOption(max),
                  }))}
                />
              </div>
            )}
          </div>
        </div>
      ))}

      <DsButton variant="link" onClick={() => onChange([...questions, { ...NEW_QUESTION }])}>
        + {en.aiLab.publish.addQuestion}
      </DsButton>
    </>
  );
};
