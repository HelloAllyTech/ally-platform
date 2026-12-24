import { FC, useRef, useState } from "react";

import { useFormContext, useWatch } from "react-hook-form";

import { Button, Input } from "@ally-ui-mono/design-system";
import { Plus, TooltipIcon, Trash } from "@assets";
import { ToggleSwitch } from "@components";
import { TextArea, Tooltip } from "@components/design-system-v2/adapters/Controls";
import { FillBlankDef, TrackFormValues } from "@types";

import { nextBlankTokenId, parseBlankTokens, QuestionPath } from "../../../trackFormUtils";

interface FillBlankEditorProps {
  questionPath: QuestionPath;
  /** Ungraded (`isGraded: false`) makes each blank's accepted answers optional. */
  graded?: boolean;
}

export const FillBlankEditor: FC<FillBlankEditorProps> = ({ questionPath, graded = true }) => {
  const { control, setValue } = useFormContext<TrackFormValues>();
  const templateRef = useRef<HTMLTextAreaElement>(null);
  const [answerDrafts, setAnswerDrafts] = useState<Record<string, string>>({});

  const templateName = `${questionPath}.template` as `sections.0.items.0.quiz.questions.0.template`;
  const blanksName = `${questionPath}.blanks` as `sections.0.items.0.quiz.questions.0.blanks`;

  const template = (useWatch({ control, name: templateName }) ?? "") as string;
  const blanks = (useWatch({ control, name: blanksName }) ?? []) as FillBlankDef[];

  const tokens = parseBlankTokens(template);

  const setTemplate = (next: string) => setValue(templateName, next, { shouldDirty: true });
  const setBlanks = (next: FillBlankDef[]) => setValue(blanksName, next, { shouldDirty: true });

  const getBlank = (token: string): FillBlankDef =>
    blanks.find(blank => blank.id === token) ?? { id: token, acceptedAnswers: [] };

  const upsertBlank = (token: string, patch: Partial<FillBlankDef>) => {
    const existing = getBlank(token);
    const merged = { ...existing, ...patch };
    const others = blanks.filter(blank => blank.id !== token);
    setBlanks([...others, merged]);
  };

  const insertBlank = () => {
    const tokenId = nextBlankTokenId(template);
    const textarea = templateRef.current;
    const insertion = `{{${tokenId}}}`;
    if (textarea) {
      const start = textarea.selectionStart ?? template.length;
      const end = textarea.selectionEnd ?? template.length;
      setTemplate(template.slice(0, start) + insertion + template.slice(end));
    } else {
      setTemplate(`${template}${insertion}`);
    }
  };

  const addAnswer = (token: string) => {
    const draft = (answerDrafts[token] ?? "").trim();
    if (!draft) return;
    const existing = getBlank(token);
    if (existing.acceptedAnswers.includes(draft)) return;
    upsertBlank(token, { acceptedAnswers: [...existing.acceptedAnswers, draft] });
    setAnswerDrafts(prev => ({ ...prev, [token]: "" }));
  };

  const removeAnswer = (token: string, answer: string) => {
    const existing = getBlank(token);
    upsertBlank(token, {
      acceptedAnswers: existing.acceptedAnswers.filter(item => item !== answer),
    });
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between">
          <span className="inline-flex items-center gap-1">
            <label className="text-sm font-medium text-typography-800">Template</label>
            <Tooltip
              label="Inserts a {{token}} placeholder at your cursor. Each token becomes a blank learners fill in, with its own accepted answers below."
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
          <Button variant="link" onClick={insertBlank} icon={<Plus className="w-4 h-4" />}>
            Insert blank
          </Button>
        </div>
        <TextArea
          id="fill-blank-template"
          labelText="Template"
          hideLabel
          ref={templateRef}
          value={template}
          onChange={event => setTemplate(event.target.value)}
          rows={3}
          placeholder="The capital of France is {{b1}}."
          className="w-full font-mono"
        />
        <span className="text-xs text-typography-500">
          Use “Insert blank” to add a {"{{token}}"} placeholder for each answer.
        </span>
      </div>

      {tokens.length > 0 && (
        <div className="flex flex-col gap-3">
          {!graded && (
            <p className="text-xs text-typography-500">
              Accepted answers are optional — this question isn&apos;t graded.
            </p>
          )}
          {tokens.map(token => {
            const blank = getBlank(token);
            return (
              <div
                key={token}
                className="border border-border-light rounded-md p-3 flex flex-col gap-2"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-mono text-typography-700">{`{{${token}}}`}</span>
                  <label className="flex items-center gap-2 text-xs text-typography-600">
                    Case sensitive
                    <Tooltip
                      label="When off, an answer matches regardless of capitalization. When on, learners must match the capitalization exactly."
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
                    <ToggleSwitch
                      enabled={blank.caseSensitive ?? false}
                      onChange={value => upsertBlank(token, { caseSensitive: value })}
                    />
                  </label>
                </div>
                <div className="flex flex-wrap gap-2">
                  {blank.acceptedAnswers.map(answer => (
                    <span
                      key={answer}
                      className="inline-flex items-center gap-1 bg-secondary-50 border border-border-light rounded-full px-2 py-0.5 text-xs text-typography-800"
                    >
                      {answer}
                      <Button
                        variant="ghost"
                        size="sm"
                        iconOnly
                        icon={<Trash className="w-3 h-3" />}
                        onClick={() => removeAnswer(token, answer)}
                        aria-label="Remove answer"
                      />
                    </span>
                  ))}
                </div>
                <div className="flex items-center gap-2">
                  <Input
                    value={answerDrafts[token] ?? ""}
                    onChange={event =>
                      setAnswerDrafts(prev => ({ ...prev, [token]: event.target.value }))
                    }
                    onKeyDown={event => {
                      if (event.key === "Enter") {
                        event.preventDefault();
                        addAnswer(token);
                      }
                    }}
                    placeholder="Add an accepted answer"
                  />
                  <Button variant="secondary" size="sm" onClick={() => addAnswer(token)}>
                    Add
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
