import React, { useMemo, useState } from "react";

import { toast } from "sonner";

import { InlineLoading } from "@ally-ui-mono/ui-shared";
import { hubErrorMessage } from "@api/productHub";
import {
  type HubPassPerson,
  useGetHubPassPeopleQuery,
  usePassHubQuestionMutation,
} from "@api/productHubNeedsYou";

import { DecisionCard, type DecisionOption } from "../components/DecisionCard";
import { decisionCardCopy as dc, needsYouCopy as c } from "../copy";
import { pickerLabeller } from "../pickerLabels";

export const linkButton =
  "min-h-11 border-0 bg-transparent p-0 text-sm text-primary-500 underline-offset-2 hover:underline disabled:opacity-50";
export const quietButton =
  "min-h-11 border-0 bg-transparent p-0 text-sm text-typography-700 underline-offset-2 hover:underline disabled:opacity-50";
export const primaryButton =
  "min-h-10 border-0 bg-primary-500 px-4 text-sm text-white hover:bg-primary-600 disabled:opacity-50";

const countsWord = (p: HubPassPerson) =>
  p.counts === "all"
    ? c.pass.countsAll
    : p.counts === "some"
      ? c.pass.countsSome
      : c.pass.countsNone;

/**
 * "Pass to…" / "Pass on…" as the shared card (board A, "Pass to… itself"): the people ally-be
 * says can take this card (only people who can see the Hub) are the options, the first one
 * suggested by expertise Recommended, each saying whether their answer would settle the check.
 * The box is the note; the button names who it goes to.
 */
export const PassPanel: React.FC<{
  questionId: string;
  onCancel: () => void;
  onDone?: () => void;
  passingOn?: boolean;
  /** Chunk 10m: what to offer when nobody else can take it (the owner answers it themselves). */
  whenNobody?: React.ReactNode;
}> = ({ questionId, onCancel, onDone, passingOn, whenNobody }) => {
  const { data, isLoading } = useGetHubPassPeopleQuery(questionId);
  const [pass, passing] = usePassHubQuestionMutation();
  const people = useMemo(
    () => [...(data?.people ?? [])].sort((x, y) => Number(y.suggested) - Number(x.suggested)),
    [data],
  );
  const labelOf = pickerLabeller(people, p => p.name ?? `#${p.userId}`);
  const firstSuggested = people.find(p => p.suggested)?.userId ?? null;
  const options: DecisionOption[] = people.map(p => ({
    key: String(p.userId),
    label: labelOf(p),
    description: dc.pass.reason(p.tags, countsWord(p)),
    recommended: p.userId === firstSuggested,
    reason: p.userId === firstSuggested ? dc.pass.suggestedReason : null,
  }));
  const [shown, setShown] = useState(false);
  const nameOf = (key: string | undefined) => {
    const p = people.find(x => String(x.userId) === key);
    return p ? labelOf(p) : null;
  };

  if (isLoading)
    return (
      <div
        role="status"
        data-testid="product-hub-pass"
        className="flex items-center gap-2 border border-solid border-border-light bg-white px-3.5 py-3 text-sm text-typography-700"
      >
        <InlineLoading />
        <span>{c.pass.loading}</span>
      </div>
    );
  if (people.length === 0)
    return (
      <div
        data-testid="product-hub-pass"
        className="flex flex-col gap-2 border border-solid border-border-light bg-white px-3.5 py-3"
      >
        <p className="m-0 text-sm text-typography-700">{c.pass.nobody}</p>
        {whenNobody}
        <button type="button" className={`${quietButton} self-start`} onClick={onCancel}>
          {c.cancel}
        </button>
      </div>
    );
  return (
    <DecisionCard
      kind="pass"
      compact
      testId="product-hub-pass"
      context={passingOn ? c.pass.titleOn : dc.pass.context}
      question={dc.pass.question}
      options={shown ? options : options.slice(0, 4)}
      box={dc.pass.box}
      busy={passing.isLoading}
      after={
        !shown && options.length > 4 ? (
          <button
            type="button"
            className={`${quietButton} min-h-0 self-start`}
            onClick={() => setShown(true)}
          >
            {c.pass.everyone} ({options.length - 4})
          </button>
        ) : null
      }
      primary={{
        label: d => {
          const name = nameOf(d.picked[0]);
          return name ? dc.passToNamed(name) : c.pass.send;
        },
        ready: d => d.picked.length > 0,
        onConfirm: d => {
          const to = Number(d.picked[0]);
          const name = nameOf(d.picked[0]) ?? `#${to}`;
          void pass({ questionId, toUserId: to, note: d.own.trim() || undefined })
            .unwrap()
            .then(() => {
              toast.success(c.pass.sent(name));
              onDone?.();
            })
            .catch(e => toast.error(hubErrorMessage(e, c.failed)));
        },
      }}
      moves={[{ label: c.cancel, onSelect: onCancel }]}
    />
  );
};
