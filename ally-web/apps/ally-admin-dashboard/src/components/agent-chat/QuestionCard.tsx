import React, { useEffect, useMemo, useRef, useState } from "react";

import { en } from "@constants";
import { AgentQuestionEvent, AgentQuestionOption, AgentStructuredAnswer } from "@types";

import { Button, Input, Textarea } from "../v2";

import "./agentChat.css";

/** What the chat sends back for an answered card. */
export interface AgentAnswerPayload {
  message: string;
  questionId: string;
  answer?: AgentStructuredAnswer;
}

export type AgentQuestionStrings = typeof en.agentChat.question;

/** What a `renderOptions` picker is handed: the options, the current pick, and how to pick. */
export interface AgentOptionPickerProps {
  options: AgentQuestionOption[];
  /** Selected option ids. Always empty for singleSelect, where a pick answers at once. */
  selected: string[];
  onSelect: (optionId: string) => void;
  disabled: boolean;
}

export interface QuestionCardProps {
  question: AgentQuestionEvent;
  /** On resume: a plain freeText/singleSelect answer (locks the card). */
  answeredWith?: string;
  /** On resume: a structured multi-select/dropdown answer (locks the card). */
  answeredAnswer?: AgentStructuredAnswer;
  /**
   * Sends the answer. May resolve `false` to say the server never received it (the turn was
   * refused because another was still streaming), which unlocks the card so it can be answered
   * again instead of sitting frozen on a reply nobody got. May resolve `"open"` when the host
   * took the pick itself without sending (a picker it opened, a page in a new tab): the card
   * unlocks quietly and locks once the host delivers an answer (`answeredWith`).
   */
  onAnswer: (payload: AgentAnswerPayload) => void | Promise<boolean | void | "open">;
  disabled?: boolean;
  /** Pinned above the feed (Builder's mid-build pause) rather than inline: marked until answered. */
  emphasised?: boolean;
  /** The feature's own wording where it differs from the shared `en.agentChat.question`. */
  strings?: Partial<AgentQuestionStrings>;
  /**
   * Draws a select question's options in place of the card's own list, for options that need more
   * than a label to choose between — the character interview's voices, which are picked by ear.
   * A pick through it is single (a second pick replaces the first): singleSelect answers on the
   * click, and the other kinds confirm as usual.
   */
  renderOptions?: (picker: AgentOptionPickerProps) => React.ReactNode;
  /**
   * Less to read (Course Copilot): the reason for asking folds behind a "Why this question?"
   * toggle, and option descriptions shrink to one line with the full text on hover.
   */
  compact?: boolean;
  /**
   * FX15 F8 (D-15): the host's own message box answers this card (the bot Copilot), so the card
   * draws no box of its own: no free-text box and no "Something else" field. Options and their
   * buttons stay as shortcuts.
   */
  answerOutside?: boolean;
  /**
   * Move focus to the question's prompt when the card appears (accessibility spike Q5). Only the
   * full-screen interview sets it: in a pane beside a form, a new question must never pull focus
   * away from a field the author is typing in. Off by default.
   */
  focusOnMount?: boolean;
  /**
   * Good Bots phase 3: "Help me decide" asks the agent to set out the options' trade-offs (the host
   * sends the message); "Use your recommendation" answers with the recommended option(s). Each
   * shows only when given, and only while the card is open.
   */
  onHelpDecide?: (question: AgentQuestionEvent) => void;
  offerRecommendation?: boolean;
}

/** Ids tying a card's parts together for assistive tech (accessibility spike Q1, Q4). */
export const questionCardIds = (questionId: string) => {
  const base = `agent-q-${String(questionId).replace(/[^A-Za-z0-9_-]/g, "_")}`;
  return {
    prompt: `${base}-prompt`,
    summary: `${base}-summary`,
    waiting: `${base}-waiting`,
    option: (optionId: string) => `${base}-opt-${String(optionId).replace(/[^A-Za-z0-9_-]/g, "_")}`,
  };
};

/** A checkbox with its words: one line of a multi-select, or the "None of these" entry. */
const CheckLine: React.FC<{
  id: string;
  label: string;
  checked: boolean;
  disabled: boolean;
  onChange: (checked: boolean) => void;
}> = ({ id, label, checked, disabled, onChange }) => (
  <label className="ally-chat__check" htmlFor={id}>
    <Input
      id={id}
      type="checkbox"
      checked={checked}
      disabled={disabled}
      onChange={event => onChange(event.target.checked)}
    />
    <span>{label}</span>
  </label>
);

/**
 * A question from the agent, rendered as an answer card — shared by Builder, Course Copilot and
 * the character interview.
 *
 * Single-select and free text answer inline; multi-select and dropdown gather a set and confirm.
 * The recommended option is marked and sorted first so the common case is one click without
 * reading four descriptions, the `rationale` says why the question is being asked now, and an
 * "own answer" entry is offered whenever the agent allows one — an option list the admin can't
 * step outside of forces a wrong answer.
 *
 * Once answered the card locks and shows what was said, including on resume: a re-openable
 * question would let the transcript and what the agent recorded disagree.
 */
export const QuestionCard: React.FC<QuestionCardProps> = ({
  question,
  answeredWith,
  answeredAnswer,
  onAnswer,
  disabled = false,
  emphasised = false,
  strings: stringOverrides,
  renderOptions,
  compact = false,
  answerOutside = false,
  focusOnMount = false,
  onHelpDecide,
  offerRecommendation = false,
}) => {
  const strings: AgentQuestionStrings = { ...en.agentChat.question, ...stringOverrides };
  // Build in minutes (25 Dec): a step of a bot's setup, with its place ("Step 2 of 6").
  const setupStep = (
    question as { interview?: { topic?: string; position?: number; total?: number } }
  ).interview;
  // A go-live step or a "fix this answer" step: the Copilot already said what to type.
  const guidedStep = setupStep?.topic === "golive" || setupStep?.topic === "fix";

  // The question is agent-authored, so `options` can arrive as anything. Normalise once, then
  // sort recommended first — the eye lands on it before the alternatives, which is the point of
  // recommending anything.
  const options = useMemo(() => {
    const normalized = Array.isArray(question.options) ? question.options : [];
    return [...normalized].sort(
      (a, b) => Number(Boolean(b.recommended)) - Number(Boolean(a.recommended)),
    );
  }, [question.options]);

  const ids = questionCardIds(question.id);
  const promptRef = useRef<HTMLParagraphElement>(null);
  const summaryRef = useRef<HTMLParagraphElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);

  // Q5: focus is explicit. The prompt takes it (not an option), so the question is read first.
  useEffect(() => {
    if (focusOnMount) promptRef.current?.focus();
    // Once, when the card appears.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const labelFor = (id: string) => options.find(o => o.id === id)?.label ?? id;

  const isSelect =
    question.kind === "singleSelect" ||
    question.kind === "multiSelect" ||
    question.kind === "dropdown";

  const summarizeAnswer = (answer?: AgentStructuredAnswer): string | null => {
    if (!answer) return null;
    if (answer.none) return strings.noneOfThese;
    const parts = [
      ...(Array.isArray(answer.selectedOptionIds) ? answer.selectedOptionIds : []).map(labelFor),
      ...(Array.isArray(answer.customValues) ? answer.customValues : []),
    ];
    return parts.length ? parts.join(", ") : null;
  };

  const [lockedSummary, setLockedSummary] = useState<string | null>(
    answeredWith ?? summarizeAnswer(answeredAnswer),
  );
  const answered = lockedSummary !== null;
  // An answer the host delivered later (a pick made in a picker it opened) locks the card too.
  useEffect(() => {
    if (answeredWith && lockedSummary === null) setLockedSummary(answeredWith);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [answeredWith]);
  // Q2 and Q6: where focus goes after this card's own answer is locked or refused.
  const [focusTarget, setFocusTarget] = useState<{ kind: "summary" | "retry"; n: number } | null>(
    null,
  );
  const chosenRef = useRef<string | null>(null);
  const [refused, setRefused] = useState(false);

  // Multi-select / dropdown working state.
  const [selected, setSelected] = useState<string[]>([]);
  const [customValues, setCustomValues] = useState<string[]>([]);
  const [noneSelected, setNoneSelected] = useState(false);
  const [customDraft, setCustomDraft] = useState("");
  const [freeText, setFreeText] = useState("");

  /**
   * Lock the card, then send. It locks optimistically so the same answer can't be clicked twice,
   * but a turn the server refused outright leaves nothing behind — so the lock comes back off.
   */
  const submit = (summary: string, payload: AgentAnswerPayload, chosen?: string) => {
    chosenRef.current = chosen ?? null;
    setRefused(false);
    setLockedSummary(summary || strings.noneOfThese);
    // Q2: the clicked control unmounts when the card locks; focus goes to the locked summary
    // instead of falling to <body>.
    setFocusTarget({ kind: "summary", n: Date.now() });
    void Promise.resolve(onAnswer(payload)).then(delivered => {
      if (delivered === "open") {
        setLockedSummary(null);
        return;
      }
      if (delivered === false) {
        // Q6: say so, and put focus back where the answer was given.
        setLockedSummary(null);
        setRefused(true);
        setFocusTarget({ kind: "retry", n: Date.now() });
      }
    });
  };

  useEffect(() => {
    if (!focusTarget) return;
    if (focusTarget.kind === "summary") {
      // The summary sits where the click was, so it needs no scroll; scrolling here pulled the
      // page back from a picker the answer had just opened below (Ankita's test, 2026-12-15).
      summaryRef.current?.focus({ preventScroll: true });
      return;
    }
    const root = bodyRef.current;
    if (!root) return;
    const chosen = chosenRef.current
      ? root.querySelector<HTMLElement>(`[data-option-id="${CSS.escape(chosenRef.current)}"]`)
      : null;
    (chosen ?? root.querySelector<HTMLElement>("textarea, input, button"))?.focus();
  }, [focusTarget]);

  const submitFreeText = () => {
    const trimmed = freeText.trim();
    if (!trimmed || answered || disabled) return;
    submit(trimmed, { message: trimmed, questionId: question.id });
  };

  const submitSingle = (option: AgentQuestionOption) => {
    if (answered || disabled) return;
    submit(
      option.label,
      {
        message: option.label,
        questionId: question.id,
        answer: { selectedOptionIds: [option.id] },
      },
      option.id,
    );
  };

  // Good Bots phase 3: the recommended option(s), answered as a pick of them.
  const recommendedOptions = options.filter(o => o.recommended);
  const canUseRecommendation =
    offerRecommendation &&
    recommendedOptions.length > 0 &&
    (question.kind === "singleSelect" || question.kind === "multiSelect");
  const submitRecommended = () => {
    if (answered || disabled || !recommendedOptions.length) return;
    const summary = recommendedOptions.map(o => o.label).join(", ");
    submit(
      summary,
      {
        message: summary,
        questionId: question.id,
        answer: { selectedOptionIds: recommendedOptions.map(o => o.id) },
      },
      recommendedOptions[0].id,
    );
  };

  const submitSingleCustom = () => {
    const trimmed = customDraft.trim();
    if (!trimmed || answered || disabled) return;
    submit(trimmed, {
      message: trimmed,
      questionId: question.id,
      answer: { customValues: [trimmed] },
    });
  };

  const submitNone = () => {
    if (answered || disabled) return;
    submit(strings.noneOfThese, {
      message: strings.noneOfThese,
      questionId: question.id,
      answer: { none: true },
    });
  };

  /** A `renderOptions` pick is single, so picking replaces the pick (and picking it again clears it). */
  const selectOnly = (id: string) => {
    setNoneSelected(false);
    setSelected(prev => (prev[0] === id ? [] : [id]));
  };

  const toggleOption = (id: string, checked: boolean) => {
    setNoneSelected(false);
    setSelected(prev => (checked ? [...prev, id] : prev.filter(x => x !== id)));
  };

  const addCustomValue = () => {
    const trimmed = customDraft.trim();
    if (!trimmed) return;
    setNoneSelected(false);
    setCustomValues(prev => (prev.includes(trimmed) ? prev : [...prev, trimmed]));
    setCustomDraft("");
  };

  const selectedCount = selected.length + customValues.length;
  const minSelections = question.minSelections ?? 1;
  const canConfirmMulti = noneSelected || selectedCount >= minSelections;

  const confirmMulti = () => {
    if (answered || disabled || !canConfirmMulti) return;
    if (noneSelected) {
      submitNone();
      return;
    }
    const message = [...selected.map(labelFor), ...customValues].join(", ");
    submit(message, {
      message,
      questionId: question.id,
      answer: {
        ...(selected.length ? { selectedOptionIds: selected } : {}),
        ...(customValues.length ? { customValues } : {}),
      },
    });
  };

  const renderCustomEntry = (onAdd: () => void) => (
    <div className="ally-chat__custom">
      <Input
        id={`agent-chat-custom-${question.id}`}
        type="text"
        aria-label={strings.addCustom}
        placeholder={strings.addCustomPlaceholder}
        value={customDraft}
        disabled={disabled || answered}
        onChange={event => setCustomDraft(event.target.value)}
        onKeyDown={event => {
          if (event.key === "Enter") {
            event.preventDefault();
            onAdd();
          }
        }}
      />
      <Button
        variant="secondary"
        className="ally-chat__btn"
        disabled={disabled || answered || !customDraft.trim()}
        onClick={onAdd}
      >
        {strings.add}
      </Button>
    </div>
  );

  /**
   * "None of these" for the confirm-then-submit kinds, wherever the agent allows it — a dropdown
   * that left it out made `allowNone` unanswerable (the interview's voice question is asked as a
   * dropdown precisely so a character can be saved without a voice).
   */
  const renderNoneOption = () =>
    question.allowNone ? (
      <CheckLine
        id={`agent-chat-none-${question.id}`}
        label={strings.noneOfThese}
        checked={noneSelected}
        disabled={disabled}
        onChange={checked => {
          setNoneSelected(checked);
          if (checked) {
            setSelected([]);
            setCustomValues([]);
          }
        }}
      />
    ) : null;

  const renderConfirmRow = () => (
    <div className="ally-chat__confirm">
      <span className="ally-chat__count" aria-live="polite">
        {noneSelected ? strings.noneOfThese : strings.selectedCountLabel(selectedCount)}
        {!noneSelected && minSelections > 1 && selectedCount < minSelections
          ? ` · ${strings.minSelectionsHint(minSelections)}`
          : ""}
      </span>
      <Button
        variant="primary"
        className="ally-chat__btn"
        disabled={disabled || !canConfirmMulti}
        onClick={confirmMulti}
      >
        {strings.confirmSelection}
      </Button>
    </div>
  );

  const renderBody = () => {
    if (answered) {
      return (
        <div className="ally-chat__answered">
          <span className="ally-chat__answered-tag">{strings.answeredLabel}</span>
          <p
            id={ids.summary}
            ref={summaryRef}
            tabIndex={-1}
            aria-labelledby={`${ids.prompt} ${ids.summary}`}
            className="ally-chat__answered-text"
          >
            {lockedSummary}
          </p>
        </div>
      );
    }

    if (!isSelect && answerOutside) {
      return (
        <div className="ally-chat__body">
          <p className="ally-chat__hint" data-testid="question-answer-below">
            {strings.answerBelow}
          </p>
        </div>
      );
    }

    if (!isSelect) {
      return (
        <div className="ally-chat__body">
          <Textarea
            id={`agent-chat-question-${question.id}`}
            // Q4: named by the question, not the placeholder. Q10: the Enter hint below is tied to
            // the box as its description.
            aria-labelledby={ids.prompt}
            aria-describedby={`agent-chat-question-${question.id}-hint`}
            value={freeText}
            onChange={event => setFreeText(event.target.value)}
            placeholder={strings.freeTextPlaceholder}
            disabled={disabled}
            rows={2}
            onKeyDown={event => {
              if (event.key === "Enter" && !event.shiftKey) {
                event.preventDefault();
                submitFreeText();
              }
            }}
          />
          <p id={`agent-chat-question-${question.id}-hint`} className="ally-chat__hint">
            {strings.enterHint}
          </p>
          <div className="ally-chat__end">
            <Button
              variant="primary"
              className="ally-chat__btn"
              disabled={disabled || !freeText.trim()}
              onClick={submitFreeText}
            >
              {strings.submitAnswer}
            </Button>
          </div>
        </div>
      );
    }

    // The feature draws the options; the card keeps the answering contract. Keyed on the feature
    // choosing to, not on `question.kind`: the interviewer asks about voices as `dropdown` or as
    // `singleSelect`, and both need the voice rows.
    if (renderOptions) {
      const answersOnClick = question.kind === "singleSelect";
      return (
        <div className="ally-chat__body" role="group" aria-labelledby={ids.prompt}>
          {renderOptions({
            options,
            selected: answersOnClick ? [] : selected,
            onSelect: id => {
              if (!answersOnClick) {
                selectOnly(id);
                return;
              }
              const option = options.find(o => o.id === id);
              if (option) submitSingle(option);
            },
            disabled,
          })}
          {answersOnClick ? (
            question.allowNone && (
              <div>
                <Button
                  variant="ghost"
                  className="ally-chat__btn"
                  disabled={disabled}
                  onClick={submitNone}
                >
                  {strings.noneOfThese}
                </Button>
              </div>
            )
          ) : (
            <>
              {renderNoneOption()}
              {renderConfirmRow()}
            </>
          )}
        </div>
      );
    }

    // Single select — one click answers. Each option shows its trade-off, so the choice is made
    // from the card rather than from memory of the chat.
    if (question.kind === "singleSelect") {
      return (
        <>
          {/* Q1: the options are a group named by the question, so tabbing into one says what it
              answers. Each option is named by its label (and "Recommended"); its trade-off is
              its description, not part of its name. */}
          <div
            className={
              // Build in minutes (25 Dec): a setup step's ready answers are chips to tap, as on the
              // setup screen, when none of them needs a description.
              setupStep && options.every(o => !o.description)
                ? "ally-chat__body ally-chat__body--chips"
                : "ally-chat__body"
            }
            role="group"
            aria-labelledby={ids.prompt}
          >
            {options.map(option => {
              const optionId = ids.option(option.id);
              return (
                <Button
                  key={option.id}
                  variant="bare"
                  data-option-id={option.id}
                  // Q7: still in the tab order while a reply streams, with the reason.
                  aria-disabled={disabled || undefined}
                  aria-labelledby={`${optionId}-label${option.recommended ? ` ${optionId}-rec` : ""}`}
                  aria-describedby={
                    [option.description ? `${optionId}-desc` : null, disabled ? ids.waiting : null]
                      .filter(Boolean)
                      .join(" ") || undefined
                  }
                  onClick={() => submitSingle(option)}
                  className={
                    option.recommended
                      ? "ally-chat__option ally-chat__option--recommended"
                      : "ally-chat__option"
                  }
                >
                  <span className="ally-chat__option-head">
                    <span id={`${optionId}-label`} className="ally-chat__option-label">
                      {option.label}
                    </span>
                    {/* A span, not a button: a button inside this option button is invalid DOM that
                        also steals the click. */}
                    {option.recommended && (
                      <span id={`${optionId}-rec`} className="ally-chat__option-rec">
                        {strings.recommended}
                      </span>
                    )}
                  </span>
                  {option.description && (
                    <span
                      id={`${optionId}-desc`}
                      // Q8: the full text also shows to a keyboard user on focus, not only on hover.
                      className={
                        compact
                          ? "ally-chat__option-desc ally-chat__option-desc--clamp"
                          : "ally-chat__option-desc"
                      }
                      title={compact ? option.description : undefined}
                    >
                      {option.description}
                    </span>
                  )}
                </Button>
              );
            })}
            {question.allowNone && (
              <Button
                variant="ghost"
                className="ally-chat__btn"
                disabled={disabled}
                onClick={submitNone}
              >
                {strings.noneOfThese}
              </Button>
            )}
          </div>
          {question.allowCustom && !answerOutside && renderCustomEntry(submitSingleCustom)}
        </>
      );
    }

    if (question.kind === "dropdown") {
      // A list of ticks in a scrolling box: the same pick as a multi-select, with the options
      // drawn by the card itself (a feature that needs more than a label uses `renderOptions`).
      return (
        <div className="ally-chat__body" role="group" aria-labelledby={ids.prompt}>
          <div className="ally-chat__checks">
            {options.map(option => (
              <CheckLine
                key={option.id}
                id={`agent-chat-opt-${question.id}-${option.id}`}
                label={option.label}
                checked={selected.includes(option.id)}
                disabled={disabled}
                onChange={checked => {
                  setNoneSelected(false);
                  toggleOption(option.id, checked);
                }}
              />
            ))}
          </div>
          {question.allowCustom && !answerOutside && renderCustomEntry(addCustomValue)}
          {customValues.length > 0 && <p className="ally-chat__hint">{customValues.join(", ")}</p>}
          {renderNoneOption()}
          {renderConfirmRow()}
        </div>
      );
    }

    return (
      <div className="ally-chat__body" role="group" aria-labelledby={ids.prompt}>
        {options.map(option => (
          <CheckLine
            key={option.id}
            id={`agent-chat-opt-${question.id}-${option.id}`}
            label={option.description ? `${option.label} — ${option.description}` : option.label}
            checked={selected.includes(option.id)}
            disabled={disabled}
            onChange={checked => toggleOption(option.id, checked)}
          />
        ))}
        {customValues.map(value => (
          <CheckLine
            key={`custom-${value}`}
            id={`agent-chat-custom-opt-${question.id}-${value}`}
            label={value}
            checked
            disabled={disabled}
            onChange={checked => {
              if (!checked) setCustomValues(prev => prev.filter(v => v !== value));
            }}
          />
        ))}
        {renderNoneOption()}
        {question.allowCustom && !answerOutside && renderCustomEntry(addCustomValue)}
        {renderConfirmRow()}
      </div>
    );
  };

  return (
    <div className="ally-chat__card-row">
      <div
        className={
          emphasised && !answered
            ? "ally-chat__card ally-chat__card--emphasised"
            : "ally-chat__card"
        }
      >
        {setupStep?.position && setupStep.total && !answered ? (
          <p className="ally-chat__step" data-testid="question-step">
            {/* COPY: needs approval (build in minutes, 25 Dec) */}
            {`Step ${setupStep.position} of ${setupStep.total}`}
          </p>
        ) : null}
        <p id={ids.prompt} ref={promptRef} tabIndex={-1} className="ally-chat__prompt">
          {question.prompt}
        </p>
        {/* Why this question, now — tells a clarification apart from a fresh line of enquiry,
            which is otherwise invisible to the reader. */}
        {question.rationale &&
          // A setup step's "why it matters" is one short line: always in view, never folded away.
          (compact && !setupStep ? (
            <details className="ally-chat__why">
              <summary className="ally-chat__why-toggle">{strings.whyAsked}</summary>
              <p>{question.rationale}</p>
            </details>
          ) : (
            <p className="ally-chat__why ally-chat__why--italic">{question.rationale}</p>
          ))}
        <div ref={bodyRef}>{renderBody()}</div>
        {!answered && !disabled && (canUseRecommendation || onHelpDecide) && (
          <div className="ally-chat__more">
            {canUseRecommendation && (
              <Button variant="secondary" className="ally-chat__btn" onClick={submitRecommended}>
                {strings.useRecommendation}
              </Button>
            )}
            {onHelpDecide && !(setupStep && options.length > 0) && !guidedStep && (
              <Button
                variant="ghost"
                className="ally-chat__btn"
                onClick={() => onHelpDecide(question)}
              >
                {strings.helpDecide}
              </Button>
            )}
          </div>
        )}
        {refused && !answered && (
          <p className="ally-chat__refused" role="alert">
            {strings.notSent}
          </p>
        )}
        {disabled && !answered && (
          <span id={ids.waiting} className="ally-sr-only">
            {strings.waitingForReply}
          </span>
        )}
      </div>
    </div>
  );
};
