import React, { useState } from "react";

import {
  useAnswerLaterMutation,
  useAddAnswerRowsMutation,
  useGetAssistantAnswersQuery,
  usePreviewAnswerRowsMutation,
} from "@api";
import type { AnswerBecame, AnswerRowsPreview, AssistantAnswer } from "@api";
import { Button } from "@components/button";
import { ButtonVariant } from "@components/types";

import { BUILD_COPY } from "../../Onboarding/create/copy";
import { ANSWERS_COPY as C } from "../copy/answers";
import { Group } from "../fields";

import type { PartId, SectionId } from "../sections";

import "./yourAnswers.css";

const fill = (text: string, values: Record<string, string | number>) =>
  text.replace(/\{(\w+)\}/g, (m, k: string) => (k in values ? String(values[k]) : m));

/** The assistant's language names (one map for the build screens), plus Hinglish. */
const LANGUAGE: Record<string, string> = {
  ...BUILD_COPY.form.languageNames,
  "hi-Latn": "Hinglish",
};

/** What an answer became, in words. */
export const becameLine = (b: AnswerBecame): string => {
  switch (b.kind) {
    case "entries":
      return b.n === 1
        ? fill(C.became.entriesOne, { list: b.listName })
        : fill(C.became.entries, { n: b.n, list: b.listName });
    case "not_turned":
      return fill(C.became.not_turned, { list: b.listName });
    case "options":
      return fill(C.became.options, { n: b.n, list: b.listName });
    case "field":
      return fill(C.became.field, { list: b.listName });
    case "languages":
      return fill(C.became.languages, {
        languages: b.languages.map(l => LANGUAGE[l] ?? l).join(", "),
      });
    case "list":
      return fill(C.became.list, { list: b.listName });
    default:
      return C.became[b.kind];
  }
};

const answerText = (a: AssistantAnswer["answer"]): string | null =>
  a === null ? null : a === true ? C.yes : a === false ? C.no : Array.isArray(a) ? a.join(", ") : a;

/** Where an answer lives now, so "Change it" opens it. */
const placeOf = (a: AssistantAnswer): { section: SectionId; part?: PartId } =>
  a.became.some(b => "list" in b)
    ? { section: "knowledge", part: "lists" }
    : a.became.some(b => b.kind === "helpline" || b.kind === "pack")
      ? { section: "settings" }
      : { section: "knowledge", part: "knows" };

/** A time as people read it: "Tue 1 Dec, 9:00 am". */
const ISO_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;
const whenText = (value: string): string => {
  const at = new Date(value);
  if (Number.isNaN(at.getTime())) return value;
  // Use the timestamp's own numeric offset if present, not the host timezone
  const m = value.match(/([+-]\d{2}):?(\d{2})$/);
  if (m) {
    const sign = m[1][0] === "-" ? -1 : 1;
    const hours = parseInt(m[1].slice(1), 10);
    const mins = parseInt(m[2], 10);
    const offsetMinutes = sign * (hours * 60 + mins);
    const local = new Date(at.getTime() + offsetMinutes * 60_000);
    return local.toLocaleString("en-IN", {
      weekday: "short",
      day: "numeric",
      month: "short",
      hour: "numeric",
      minute: "2-digit",
      timeZone: "UTC",
    });
  }
  // Fallback: no explicit offset in the string; use host timezone
  return at.toLocaleString("en-IN", {
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  });
};

/** One entry as a line: its time first, then its other details. */
export const rowLine = (values: Record<string, unknown>): string => {
  // A detail that repeats another ("Kitchen · … · Kitchen", the name and the place) shows once.
  const parts = [...new Set(Object.values(values).map(v => String(v).trim()))].filter(Boolean);
  const times = parts.filter(p => ISO_TIME.test(p)).map(whenText);
  const rest = parts.filter(p => !ISO_TIME.test(p));
  return [...rest.slice(0, 1), ...times, ...rest.slice(1)].join(" · ");
};

/**
 * UX2 (§3, P5): "Free text that describes rows is turned into rows, then shown for a one-click
 * confirm. If it can't, it's kept as a note." Nothing is saved until Add.
 */
const RowsOffer: React.FC<{ botId: string; answer: AssistantAnswer }> = ({ botId, answer }) => {
  const [preview, { isLoading: reading }] = usePreviewAnswerRowsMutation();
  const [add, { isLoading: adding }] = useAddAnswerRowsMutation();
  const [shown, setShown] = useState<AnswerRowsPreview | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const target = answer.rows!;
  const R = C.rows;

  const turn = async () => {
    setProblem(null);
    try {
      setShown(await preview({ id: botId, key: answer.key }).unwrap());
    } catch {
      setProblem(R.failed);
    }
  };
  const confirm = async () => {
    if (!shown?.rows.length) return;
    setProblem(null);
    try {
      await add({ id: botId, key: answer.key, rows: shown.rows.map(r => r.values) }).unwrap();
      setShown(null);
    } catch {
      setProblem(R.failed);
    }
  };

  if (!shown) {
    return (
      <div className="ally-answers__rows">
        <Button
          variant={ButtonVariant.SECONDARY}
          size="sm"
          type="button"
          disabled={reading}
          onClick={() => void turn()}
        >
          {reading ? R.reading : fill(R.turn, { list: target.listName })}
        </Button>
        {problem && <p className="ally-small ally-answers__problem">{problem}</p>}
      </div>
    );
  }
  const n = shown.rows.length;
  return (
    <div className="ally-answers__rows ally-answers__preview" data-testid="answer-rows-preview">
      {n ? (
        <>
          <p className="ally-answers__rows-head">
            {n === 1
              ? fill(R.foundOne, { list: shown.listName })
              : fill(R.found, { n, list: shown.listName })}
          </p>
          <ul className="ally-answers__rows-list">
            {shown.rows.map((row, i) => (
              <li key={i}>
                {rowLine(row.values)}
                {row.timeGuessed && <span className="ally-answers__guessed"> ({R.guessed})</span>}
              </li>
            ))}
          </ul>
        </>
      ) : (
        <p className="ally-answers__rows-head">{fill(R.none, { list: shown.listName })}</p>
      )}
      {shown.refused > 0 && <p className="ally-small">{fill(R.refused, { n: shown.refused })}</p>}
      {shown.leftover && <p className="ally-small">{fill(R.leftover, { text: shown.leftover })}</p>}
      <div className="ally-answers__rows-actions">
        {n > 0 && (
          <Button
            variant={ButtonVariant.PRIMARY}
            size="sm"
            type="button"
            disabled={adding}
            onClick={() => void confirm()}
          >
            {adding ? R.adding : n === 1 ? R.addOne : fill(R.add, { n })}
          </Button>
        )}
        <Button variant={ButtonVariant.TEXT} size="sm" type="button" onClick={() => setShown(null)}>
          {R.notNow}
        </Button>
      </div>
      {problem && <p className="ally-small ally-answers__problem">{problem}</p>}
    </div>
  );
};

/** UX3 (U2): only written answers are answered here; the others have their own settings. */
const writtenHere = (a: AssistantAnswer) => a.kind === "text" || a.kind === "long_text";

/**
 * UX3 (U2): "Answer it" on a skipped question opens a box under it, with Save. Saving keeps the
 * answer as typed and adds what it says to What it knows, as setup does.
 */
const AnswerNow: React.FC<{ botId: string; answer: AssistantAnswer }> = ({ botId, answer }) => {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [save, { isLoading: saving }] = useAnswerLaterMutation();
  const id = `answer-${answer.key}`;
  if (!open) {
    return (
      <Button
        variant={ButtonVariant.TEXT}
        size="sm"
        type="button"
        className="ally-answers__link"
        onClick={() => setOpen(true)}
      >
        {C.answerNow}
      </Button>
    );
  }
  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!text.trim()) return setProblem(C.later.empty);
    setProblem(null);
    try {
      await save({ id: botId, key: answer.key, answer: text.trim() }).unwrap();
      setOpen(false);
    } catch {
      setProblem(C.later.failed);
    }
  };
  return (
    <form className="ally-answers__later" onSubmit={e => void submit(e)}>
      <label className="ally-sr-only" htmlFor={id}>
        {answer.ask}
      </label>
      <textarea
        id={id}
        className="ally-input"
        rows={answer.kind === "long_text" ? 4 : 2}
        value={text}
        placeholder={C.later.placeholder}
        onChange={e => setText(e.target.value)}
        autoFocus
      />
      <div className="ally-btn-row">
        <Button variant={ButtonVariant.PRIMARY} size="sm" type="submit" disabled={saving}>
          {saving ? C.later.saving : C.later.save}
        </Button>
        <Button variant={ButtonVariant.TEXT} size="sm" type="button" onClick={() => setOpen(false)}>
          {C.later.cancel}
        </Button>
      </div>
      {problem && (
        <p className="ally-small ally-answers__problem" role="alert">
          {problem}
        </p>
      )}
    </form>
  );
};

/**
 * UX2 (§3, P5): "Nothing she said is lost." Every answer from setup, as written, with what it
 * became ("→ 3 entries in Volunteer shifts", "→ added to What it knows"), or, when no row could be
 * made from it, "Not turned into … yet. Add them now". Changing one opens where it lives now.
 */
export const YourAnswers: React.FC<{
  botId: string;
  canEdit: boolean;
  go: (section: SectionId, part?: PartId) => void;
}> = ({ botId, canEdit, go }) => {
  const { data, isLoading, isError, refetch } = useGetAssistantAnswersQuery(botId);
  if (isLoading) return null;
  if (isError || !data?.template || !data.answers.length) {
    // For an editor this is the whole of How it answers: say why it's empty and where the
    // answering settings are, never a blank tab. A viewer has the read-only personality below.
    if (!canEdit) return null;
    const why = isError
      ? C.empty.failed
      : data?.template
        ? fill(C.empty.noAnswers, { template: data.template })
        : C.empty.noTemplate;
    return (
      <Group title={C.title} testId="your-answers-empty" block="your-answers">
        <p className="ally-answers__empty">{why}</p>
        <p className="ally-small">{C.empty.where}</p>
        <div className="ally-answers__empty-actions">
          <Button
            variant={ButtonVariant.PRIMARY}
            size="sm"
            type="button"
            onClick={() => go("build", "tune")}
          >
            {C.empty.openTune}
          </Button>
          {isError && (
            <Button
              variant={ButtonVariant.TEXT}
              size="sm"
              type="button"
              onClick={() => void refetch()}
            >
              {C.empty.retry}
            </Button>
          )}
        </div>
      </Group>
    );
  }
  return (
    <Group
      title={C.title}
      hint={fill(C.hint, { template: data.template })}
      testId="your-answers"
      block="your-answers"
    >
      <ul className="ally-answers">
        {data.answers.map(a => {
          const text = answerText(a.answer);
          const place = placeOf(a);
          const notTurned = a.became.find(b => b.kind === "not_turned");
          return (
            <li key={a.key} className="ally-answers__item" data-testid="your-answer">
              <p className="ally-answers__ask">{a.ask}</p>
              {text ? (
                <q className="ally-answers__text">{text}</q>
              ) : (
                <p className="ally-small">{C.skipped}</p>
              )}
              {a.became
                .filter(b => b.kind !== "not_turned")
                .map(b => (
                  <p key={b.kind + ("list" in b ? b.list : "")} className="ally-answers__became">
                    {becameLine(b)}
                  </p>
                ))}
              {notTurned && (
                <p className="ally-answers__became ally-answers__became--warn">
                  {becameLine(notTurned)}{" "}
                  {canEdit && (
                    <Button
                      variant={ButtonVariant.TEXT}
                      size="sm"
                      type="button"
                      className="ally-answers__link"
                      onClick={() => go("knowledge", "lists")}
                    >
                      {C.became.addNow}
                    </Button>
                  )}
                </p>
              )}
              {canEdit && a.rows && <RowsOffer botId={botId} answer={a} />}
              {canEdit && !text && writtenHere(a) && <AnswerNow botId={botId} answer={a} />}
              {canEdit && !notTurned && (text || !writtenHere(a)) && (
                <Button
                  variant={ButtonVariant.TEXT}
                  size="sm"
                  type="button"
                  className="ally-answers__link"
                  onClick={() => go(place.section, place.part)}
                >
                  {text ? C.change : C.answerNow}
                </Button>
              )}
            </li>
          );
        })}
      </ul>
    </Group>
  );
};
