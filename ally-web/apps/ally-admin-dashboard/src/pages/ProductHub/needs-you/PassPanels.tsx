import React, { useId, useState } from "react";

import { toast } from "sonner";

import { InlineLoading } from "@ally-ui-mono/ui-shared";
import { hubErrorMessage } from "@api/productHub";
import {
  type HubPassPerson,
  useGetHubPassPeopleQuery,
  usePassHubQuestionMutation,
  useSendBackHubQuestionMutation,
} from "@api/productHubNeedsYou";

import { needsYouCopy as c } from "../copy";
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
 * "Pass to…" / "Pass on…": the people ally-be says can take this card (only people who can see the
 * Hub), suggested by expertise first, each saying whether their answer would settle the check.
 */
export const PassPanel: React.FC<{
  questionId: string;
  onCancel: () => void;
  onDone?: () => void;
  passingOn?: boolean;
  /** Chunk 10m: what to offer when nobody else can take it (the owner answers it themselves). */
  whenNobody?: React.ReactNode;
}> = ({ questionId, onCancel, onDone, passingOn, whenNobody }) => {
  const id = useId();
  const { data, isLoading } = useGetHubPassPeopleQuery(questionId);
  const [to, setTo] = useState<number | null>(null);
  const [note, setNote] = useState("");
  const [pass, passing] = usePassHubQuestionMutation();
  const people = data?.people ?? [];
  const groups = [
    { label: c.pass.suggested, list: people.filter(p => p.suggested) },
    { label: c.pass.everyone, list: people.filter(p => !p.suggested) },
  ].filter(g => g.list.length);
  const picked = people.find(p => p.userId === to);
  const labelOf = pickerLabeller(people, p => p.name ?? `#${p.userId}`);

  return (
    <div
      data-testid="product-hub-pass"
      className="flex flex-col gap-3 border border-border-light bg-white p-4"
    >
      <h3 className="m-0 text-sm font-semibold text-typography-900">
        {passingOn ? c.pass.titleOn : c.pass.title}
      </h3>
      {isLoading ? (
        <div role="status" className="flex items-center gap-2 text-sm text-typography-700">
          <InlineLoading />
          <span>{c.pass.loading}</span>
        </div>
      ) : people.length === 0 ? (
        <>
          <p className="m-0 text-sm text-typography-700">{c.pass.nobody}</p>
          {whenNobody}
        </>
      ) : (
        <fieldset className="m-0 flex flex-col gap-3 border-0 p-0">
          <legend className="mb-1 text-xs text-typography-700">{c.pass.to}</legend>
          {groups.map(g => (
            <div key={g.label} className="flex flex-col gap-1">
              <span className="text-xs text-typography-700">{g.label}</span>
              {g.list.map(p => (
                <label
                  key={p.userId}
                  className={`flex min-h-11 cursor-pointer items-center gap-3 border px-3 py-2 ${
                    to === p.userId ? "border-primary-500 bg-[#edf5ff]" : "border-border-light"
                  }`}
                >
                  <input
                    type="radio"
                    name={`${id}-to`}
                    checked={to === p.userId}
                    onChange={() => setTo(p.userId)}
                  />
                  <span className="text-[15px] text-typography-900">{labelOf(p)}</span>
                  <span className="min-w-0 break-words text-xs text-typography-700">
                    {[p.tags.length ? c.pass.tagged(p.tags) : null, countsWord(p)]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                </label>
              ))}
            </div>
          ))}
        </fieldset>
      )}
      <label htmlFor={`${id}-note`} className="text-sm text-typography-900">
        {c.pass.note}
      </label>
      <textarea
        id={`${id}-note`}
        value={note}
        onChange={e => setNote(e.target.value)}
        rows={2}
        maxLength={500}
        className="w-full border border-border-light p-2 text-sm"
      />
      <div className="flex flex-wrap items-center gap-4">
        <button
          type="button"
          className={primaryButton}
          disabled={!to || passing.isLoading}
          onClick={() =>
            to &&
            pass({ questionId, toUserId: to, note: note.trim() || undefined })
              .unwrap()
              .then(() => {
                toast.success(c.pass.sent(picked ? labelOf(picked) : `#${to}`));
                onDone?.();
              })
              .catch(e => toast.error(hubErrorMessage(e, c.failed)))
          }
        >
          {c.pass.send}
        </button>
        <button type="button" className={quietButton} onClick={onCancel}>
          {c.cancel}
        </button>
      </div>
    </div>
  );
};

/** "Send back to …": back to whoever passed it to me, with an optional reason. */
export const SendBackPanel: React.FC<{
  questionId: string;
  to: string;
  onCancel: () => void;
  onDone?: () => void;
}> = ({ questionId, to, onCancel, onDone }) => {
  const id = useId();
  const [reason, setReason] = useState("");
  const [send, sending] = useSendBackHubQuestionMutation();
  return (
    <div
      data-testid="product-hub-send-back"
      className="flex flex-col gap-3 border border-border-light bg-white p-4"
    >
      <h3 className="m-0 text-sm font-semibold text-typography-900">
        {c.sendBackDialog.title(to)}
      </h3>
      <label htmlFor={`${id}-r`} className="text-sm text-typography-900">
        {c.sendBackDialog.reason}
      </label>
      <textarea
        id={`${id}-r`}
        value={reason}
        onChange={e => setReason(e.target.value)}
        rows={2}
        maxLength={500}
        className="w-full border border-border-light p-2 text-sm"
      />
      <div className="flex flex-wrap items-center gap-4">
        <button
          type="button"
          className={primaryButton}
          disabled={sending.isLoading}
          onClick={() =>
            send({ questionId, reason: reason.trim() || undefined })
              .unwrap()
              .then(() => {
                toast.success(c.sendBackDialog.sent(to));
                onDone?.();
              })
              .catch(e => toast.error(hubErrorMessage(e, c.failed)))
          }
        >
          {c.sendBackDialog.send}
        </button>
        <button type="button" className={quietButton} onClick={onCancel}>
          {c.cancel}
        </button>
      </div>
    </div>
  );
};
