import React, { useMemo, useState } from "react";

import { ArrowDown, ArrowUp } from "@icons";

import { IconButton, Slider } from "@ally-ui-mono/ui-shared";
import { Button } from "@components/design-system-v2/adapters/Button";
import { Checkbox, Tag, TextArea, TextInput } from "@components/design-system-v2/adapters/Controls";
import type { StrategyAnswerBody, StrategyQuestionOption, StrategyQuestionView } from "@types";

import { InfoTip } from "../../../../components/ally-guide/InfoTip";
import { isTypingTarget } from "../../../PmAgent/format";
import {
  ALLOCATE_TOTAL,
  MAX_FREE_TEXT,
  NOT_SURE,
  SKIP,
  StrategyCardDraft,
  allocationTotal,
  buildAnswer,
  buildFreeTextAnswer,
  formatOf,
  initialDraft,
  isSingleChoice,
  keyToIndex,
  moveItem,
  scaleBounds,
  scaleSteps,
  togglePick,
} from "../answer";
import { copy } from "../copy";
import { EvidenceChip } from "./EvidenceChip";
import { QuestionInsight } from "./QuestionInsight";

const q = copy.questions;

export interface StrategyQuestionCardProps {
  question: StrategyQuestionView;
  /** The answer is on its way: everything is disabled until the refreshed feed replaces the card. */
  sending?: boolean;
  /** The server's refusal (a 400), written for the owner. */
  error?: string | null;
  onAnswer: (body: StrategyAnswerBody) => void;
  onOpenEvidence: (id: string) => void;
}

const optionClass = (selected: boolean) =>
  `flex min-h-11 w-full cursor-pointer flex-col items-start gap-1 rounded border p-3 text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600 disabled:cursor-not-allowed disabled:opacity-60 ${
    selected
      ? "border-primary-600 bg-primary-50 ring-1 ring-primary-600"
      : "border-neutral-500 bg-white hover:border-primary-600"
  }`;

const Kbd: React.FC<{ n: number }> = ({ n }) => (
  <kbd className="rounded border border-neutral-500 px-1.5 text-xs text-typography-700">{n}</kbd>
);

/**
 * One strategy question, drawn for its format (spec §7.3): pick one, yes/no, this-or-that with
 * "how sure", pick several, rank, scale and share 100 points. Every card says why it is asked,
 * which sections it affects and its evidence, teaches one thing worth knowing (its insight), and
 * always offers Something else, Not sure and Skip.
 * With the card focused, keys 1–N choose an option (or a point on a short scale).
 */
export const StrategyQuestionCard: React.FC<StrategyQuestionCardProps> = ({
  question,
  sending = false,
  error,
  onAnswer,
  onOpenEvidence,
}) => {
  const format = formatOf(question);
  const [draft, setDraft] = useState<StrategyCardDraft>(() => initialDraft(question));
  const [problem, setProblem] = useState<string | null>(null);
  const [customOpen, setCustomOpen] = useState(false);
  const [text, setText] = useState("");
  const [textError, setTextError] = useState<string | null>(null);
  const titleId = `strategy-q-${question.id}`;

  const labelOf = useMemo(() => {
    const byId = new Map(question.evidence.map(ev => [ev.id, ev.label]));
    return (id: string, index: number) => byId.get(id) || copy.document.source(index + 1);
  }, [question.evidence]);
  const optionLabel = useMemo(() => {
    const byId = new Map(question.options.map(o => [o.id, o]));
    return (id: string) => byId.get(id);
  }, [question.options]);

  const update = (patch: Partial<StrategyCardDraft>) => {
    setDraft(d => ({ ...d, ...patch }));
    setProblem(null);
  };
  const maxPicks = question.formatConfig?.maxPicks;
  const steps = format === "scale" ? scaleSteps(question) : null;

  const submit = () => {
    const result = buildAnswer(question, draft);
    if ("error" in result) {
      setProblem(result.error);
      return;
    }
    onAnswer(result.body);
  };

  const submitCustom = () => {
    const result = buildFreeTextAnswer(text);
    if ("error" in result) {
      setTextError(result.error);
      return;
    }
    onAnswer(result.body);
  };

  const onKeyDown = (event: React.KeyboardEvent) => {
    if (sending || event.ctrlKey || event.metaKey || event.altKey) return;
    if (isTypingTarget(event.target)) return;
    const index = keyToIndex(event.key);
    if (index === null) return;
    if (format === "scale") {
      if (steps && steps[index] !== undefined) {
        event.preventDefault();
        update({ value: steps[index] });
      }
      return;
    }
    const option = question.options[index];
    if (!option) return;
    if (isSingleChoice(format)) {
      event.preventDefault();
      update({ optionId: option.id });
    } else if (format === "pick_several") {
      event.preventDefault();
      update({ optionIds: togglePick(draft.optionIds, option.id, maxPicks) });
    }
  };

  const optionEvidence = (option: StrategyQuestionOption) =>
    option.evidenceIds?.length ? (
      <div className="mt-1 flex flex-wrap gap-1 pl-1">
        {option.evidenceIds.map((id, i) => (
          <EvidenceChip
            key={id}
            id={id}
            label={labelOf(id, i)}
            onOpen={onOpenEvidence}
            disabled={sending}
          />
        ))}
      </div>
    ) : null;

  const optionText = (option: StrategyQuestionOption) => (
    <>
      <span className="flex flex-wrap items-center gap-2 text-base font-medium text-typography-900">
        {option.label}
        {option.contrarian && (
          <Tag type="warm-gray" size="sm">
            {q.contrarian}
          </Tag>
        )}
      </span>
      {option.consequence && (
        <span className="text-sm text-typography-700">{option.consequence}</span>
      )}
    </>
  );

  const singleChoice = (
    <div role="radiogroup" aria-labelledby={titleId} className="flex flex-col gap-2">
      {question.options.map((option, i) => {
        const selected = draft.optionId === option.id;
        return (
          <div key={option.id}>
            <button
              type="button"
              role="radio"
              aria-checked={selected}
              disabled={sending}
              onClick={() => update({ optionId: option.id })}
              className={optionClass(selected)}
            >
              <span className="flex items-start gap-2">
                <Kbd n={i + 1} />
                <span className="flex flex-col gap-1">{optionText(option)}</span>
              </span>
            </button>
            {optionEvidence(option)}
          </div>
        );
      })}
    </div>
  );

  const thisVsThat = (
    <div className="flex flex-col gap-4">
      <div
        role="radiogroup"
        aria-labelledby={titleId}
        className="grid grid-cols-1 items-stretch gap-2 sm:grid-cols-[1fr_auto_1fr]"
      >
        {question.options.slice(0, 2).map((option, i) => {
          const selected = draft.optionId === option.id;
          return (
            <React.Fragment key={option.id}>
              {i === 1 && (
                <span className="self-center text-center text-sm font-semibold uppercase text-typography-600">
                  {q.or}
                </span>
              )}
              <div className="flex flex-col">
                <button
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  disabled={sending}
                  onClick={() => update({ optionId: option.id })}
                  className={`${optionClass(selected)} h-full`}
                >
                  <span className="flex items-start gap-2">
                    <Kbd n={i + 1} />
                    <span className="flex flex-col gap-1">{optionText(option)}</span>
                  </span>
                </button>
                {optionEvidence(option)}
              </div>
            </React.Fragment>
          );
        })}
      </div>
      <div className="flex max-w-md flex-col gap-1">
        <Slider
          id={`${titleId}-sure`}
          labelText={q.howSure}
          min={0}
          max={100}
          step={5}
          value={draft.confidence}
          hideTextInput
          disabled={sending}
          formatLabel={(value: number) => `${value}%`}
          onChange={({ value }: { value: number }) => update({ confidence: value })}
        />
        <p className="m-0 text-sm text-typography-700" aria-live="polite">
          {q.howSureValue(draft.confidence)}
        </p>
      </div>
    </div>
  );

  const pickSeveral = (
    <fieldset className="flex flex-col gap-2" aria-labelledby={titleId}>
      <p className="m-0 text-sm text-typography-700">{q.pickHint(maxPicks)}</p>
      {question.options.map((option, i) => {
        const checked = draft.optionIds.includes(option.id);
        const full = Boolean(maxPicks && draft.optionIds.length >= maxPicks && !checked);
        return (
          <div
            key={option.id}
            className={`rounded border p-3 ${checked ? "border-primary-600 bg-primary-50" : "border-neutral-500 bg-white"}`}
          >
            <Checkbox
              id={`${titleId}-opt-${option.id}`}
              checked={checked}
              disabled={sending || full}
              labelText={
                <span className="flex flex-col gap-1">
                  <span className="flex items-center gap-2">
                    <Kbd n={i + 1} />
                    {option.label}
                    {option.contrarian && (
                      <Tag type="warm-gray" size="sm">
                        {q.contrarian}
                      </Tag>
                    )}
                  </span>
                  {option.consequence && (
                    <span className="text-sm text-typography-700">{option.consequence}</span>
                  )}
                </span>
              }
              onChange={() =>
                update({ optionIds: togglePick(draft.optionIds, option.id, maxPicks) })
              }
            />
            {optionEvidence(option)}
          </div>
        );
      })}
    </fieldset>
  );

  const rank = (
    <div className="flex flex-col gap-2">
      <p className="m-0 text-sm text-typography-700">{q.rankHint}</p>
      <ol className="m-0 flex list-none flex-col gap-2 p-0" aria-labelledby={titleId}>
        {draft.order.map((id, i) => {
          const option = optionLabel(id);
          if (!option) return null;
          return (
            <li
              key={id}
              className="flex items-center gap-3 rounded border border-neutral-500 bg-white p-2"
            >
              <span className="w-6 shrink-0 text-center text-base font-semibold text-typography-900">
                {i + 1}
              </span>
              <span className="flex min-w-0 flex-1 flex-col gap-1">
                {optionText(option)}
                {optionEvidence(option)}
              </span>
              <span className="flex shrink-0 gap-1">
                <IconButton
                  kind="ghost"
                  size="sm"
                  label={q.moveUp(option.label)}
                  disabled={sending || i === 0}
                  onClick={() => update({ order: moveItem(draft.order, i, -1) })}
                >
                  <ArrowUp size={16} aria-hidden />
                </IconButton>
                <IconButton
                  kind="ghost"
                  size="sm"
                  label={q.moveDown(option.label)}
                  disabled={sending || i === draft.order.length - 1}
                  onClick={() => update({ order: moveItem(draft.order, i, 1) })}
                >
                  <ArrowDown size={16} aria-hidden />
                </IconButton>
              </span>
            </li>
          );
        })}
      </ol>
    </div>
  );

  const { min, max } = scaleBounds(question);
  const scaleLabels = (
    <div className="flex justify-between gap-4 text-xs text-typography-700">
      <span>{question.formatConfig?.minLabel ?? min}</span>
      <span className="text-right">{question.formatConfig?.maxLabel ?? max}</span>
    </div>
  );
  const scale = (
    <div className="flex max-w-xl flex-col gap-2">
      <p className="m-0 text-sm text-typography-700">{q.scaleHint}</p>
      {steps ? (
        <>
          <div role="radiogroup" aria-labelledby={titleId} className="flex flex-wrap gap-1">
            {steps.map((value, i) => {
              const selected = draft.value === value;
              return (
                <button
                  key={value}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  aria-keyshortcuts={i < 9 ? String(i + 1) : undefined}
                  disabled={sending}
                  onClick={() => update({ value })}
                  className={`min-h-11 min-w-11 flex-1 cursor-pointer rounded border px-2 text-base font-medium focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600 disabled:cursor-not-allowed disabled:opacity-60 ${
                    selected
                      ? "border-primary-600 bg-primary-600 text-white"
                      : "border-neutral-500 bg-white text-typography-900 hover:border-primary-600"
                  }`}
                >
                  {value}
                </button>
              );
            })}
          </div>
          {scaleLabels}
        </>
      ) : (
        <>
          <Slider
            id={`${titleId}-scale`}
            labelText={question.text}
            hideLabel
            min={min}
            max={max}
            step={1}
            value={draft.value ?? Math.round((min + max) / 2)}
            disabled={sending}
            onChange={({ value }: { value: number }) => update({ value })}
          />
          {scaleLabels}
        </>
      )}
    </div>
  );

  const total = allocationTotal(draft.allocation);
  const allocate = (
    <div className="flex flex-col gap-2">
      <p className="m-0 text-sm text-typography-700">{q.allocateHint}</p>
      <ul className="m-0 flex list-none flex-col gap-2 p-0">
        {question.options.map(option => (
          <li
            key={option.id}
            className="flex flex-wrap items-center gap-3 rounded border border-neutral-500 bg-white p-2"
          >
            <span className="flex min-w-0 flex-1 flex-col gap-1">
              {optionText(option)}
              {optionEvidence(option)}
            </span>
            <span className="w-24 shrink-0">
              <TextInput
                id={`${titleId}-pts-${option.id}`}
                labelText={q.allocatePoints(option.label)}
                hideLabel
                type="number"
                inputMode="numeric"
                min={0}
                max={ALLOCATE_TOTAL}
                step={1}
                size="sm"
                placeholder="0"
                disabled={sending}
                value={draft.allocation[option.id] ?? ""}
                onChange={(event: React.ChangeEvent<HTMLInputElement>) =>
                  update({ allocation: { ...draft.allocation, [option.id]: event.target.value } })
                }
              />
            </span>
          </li>
        ))}
      </ul>
      <p
        aria-live="polite"
        className={`m-0 text-sm font-medium ${
          total === ALLOCATE_TOTAL ? "text-support-success" : "text-typography-800"
        }`}
      >
        {q.allocateTotal(total)} · {q.allocateLeft(ALLOCATE_TOTAL - total)}
      </p>
    </div>
  );

  let body: React.ReactNode;
  if (format === "this_vs_that") body = thisVsThat;
  else if (format === "pick_several") body = pickSeveral;
  else if (format === "rank") body = rank;
  else if (format === "scale") body = scale;
  else if (format === "allocate") body = allocate;
  else body = singleChoice;

  const shownError = problem ?? error ?? null;
  const origin = q.origin[question.originKind];
  const keyCount =
    format === "scale"
      ? steps
        ? Math.min(steps.length, 9)
        : 0
      : Math.min(question.options.length, 9);
  const showKeys = keyCount > 0 && (isSingleChoice(format) || format === "pick_several" || !!steps);

  return (
    // The card takes focus so its keys 1–N reach it; a keyboard user tabs onto it first.
    <article
      aria-labelledby={titleId}
      aria-busy={sending || undefined}
      tabIndex={0}
      onKeyDown={onKeyDown}
      className={`flex flex-col gap-3 rounded-md border border-border-light bg-white p-4 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600 md:p-5 ${
        sending ? "opacity-70" : ""
      }`}
    >
      <div className="flex flex-wrap items-center gap-2">
        <Tag type="purple" size="sm">
          {q.slot(question.slot)}
        </Tag>
        {origin && (
          <Tag type="gray" size="sm">
            {origin}
          </Tag>
        )}
        {question.topic && <span className="text-xs text-typography-600">{question.topic}</span>}
      </div>

      <h3 id={titleId} className="m-0 text-lg font-semibold text-typography-900">
        {question.text}
      </h3>
      {question.why && (
        <p className="m-0 text-sm text-typography-800">
          <span className="font-semibold">{q.why}: </span>
          {question.why}
        </p>
      )}
      {question.affects.length > 0 && (
        <div className="flex flex-wrap items-center gap-1 text-sm text-typography-700">
          <span className="font-semibold">{q.affects}:</span>
          {question.affects.map(a => (
            <Tag key={a.sectionKey} type="cool-gray" size="sm">
              {a.title}
            </Tag>
          ))}
        </div>
      )}
      {question.evidence.length > 0 && (
        <div className="flex flex-wrap items-center gap-1 text-sm text-typography-700">
          <span className="font-semibold">{q.evidence}:</span>
          {question.evidence.map(ev => (
            <EvidenceChip
              key={ev.id}
              id={ev.id}
              label={ev.label}
              onOpen={onOpenEvidence}
              disabled={sending}
            />
          ))}
        </div>
      )}
      {question.insight?.takeaway && (
        <QuestionInsight
          idPrefix={titleId}
          insight={question.insight}
          onOpenEvidence={onOpenEvidence}
          disabled={sending}
        />
      )}

      {body}

      {question.options.some(o => o.contrarian) && (
        <div className="flex items-center gap-1 text-xs text-typography-600">
          {q.contrarian} <InfoTip label={q.contrarianTip} ariaLabel={q.contrarian} />
        </div>
      )}
      {showKeys && <p className="m-0 text-xs text-typography-600">{q.keyboardHint(keyCount)}</p>}

      {shownError && (
        <p role="alert" className="m-0 text-sm text-support-error">
          {shownError}
        </p>
      )}
      {sending && (
        <p role="status" className="m-0 text-sm text-typography-700">
          {q.sending}
        </p>
      )}

      {customOpen ? (
        <form
          className="flex w-full flex-col gap-2"
          onSubmit={e => {
            e.preventDefault();
            submitCustom();
          }}
        >
          <TextArea
            id={`${titleId}-custom`}
            labelText={q.somethingElseLabel}
            placeholder={q.somethingElsePlaceholder}
            rows={3}
            value={text}
            disabled={sending}
            helperText={q.charactersLeft(Math.max(0, MAX_FREE_TEXT - text.trim().length))}
            onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => {
              setText(e.target.value);
              if (textError) setTextError(null);
            }}
            invalid={Boolean(textError)}
            invalidText={textError ?? ""}
            autoFocus
          />
          <div className="flex flex-wrap gap-2">
            <Button type="submit" size="md" disabled={sending}>
              {q.sendAnswer}
            </Button>
            <Button
              kind="ghost"
              size="md"
              disabled={sending}
              onClick={() => {
                setCustomOpen(false);
                setTextError(null);
              }}
            >
              {q.cancel}
            </Button>
          </div>
        </form>
      ) : null}

      <div className="flex flex-wrap items-center gap-2">
        <Button size="md" disabled={sending} onClick={submit}>
          {q.submit}
        </Button>
        {!customOpen && (
          <Button kind="tertiary" size="md" disabled={sending} onClick={() => setCustomOpen(true)}>
            {q.somethingElse}
          </Button>
        )}
        <span className="inline-flex items-center gap-1">
          <Button kind="ghost" size="md" disabled={sending} onClick={() => onAnswer(NOT_SURE)}>
            {q.notSure}
          </Button>
          <InfoTip label={q.notSureTip} ariaLabel={`About ${q.notSure.toLowerCase()}`} />
        </span>
        <span className="inline-flex items-center gap-1">
          <Button kind="ghost" size="md" disabled={sending} onClick={() => onAnswer(SKIP)}>
            {q.skip}
          </Button>
          <InfoTip label={q.skipTip} ariaLabel={`About ${q.skip.toLowerCase()}`} />
        </span>
      </div>
    </article>
  );
};
