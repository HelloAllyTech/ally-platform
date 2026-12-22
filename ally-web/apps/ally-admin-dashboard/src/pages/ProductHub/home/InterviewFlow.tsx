import React, { useState } from "react";

import { toast } from "sonner";

import { hubErrorMessage } from "@api/productHub";
import type { HubIdea } from "@api/productHubIdeas";
import {
  type HubInterview,
  useAcceptHubOpportunityMutation,
  useAnswerHubQuestionMutation,
} from "@api/productHubInterview";

import { homeCopy } from "../copy";
import { Button } from "../HubButton";
import { InlineLoading, TextArea } from "../HubControls";
import { useInterviewReply } from "./IdeaInterview";

const c = homeCopy.fullOpportunity.flow;

const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";

const QuestionStep: React.FC<{
  card: NonNullable<HubInterview["current"]>;
  busy: boolean;
  onAnswer: (words: string) => Promise<void>;
}> = ({ card, busy, onAnswer }) => {
  const [picked, setPicked] = useState<string[]>([]);
  const [own, setOwn] = useState("");
  const words = [...picked, own.trim()].filter(Boolean).join("\n");
  const send = async () => {
    if (!words || busy) return;
    await onAnswer(words);
  };
  const toggle = (label: string) =>
    setPicked(prev =>
      card?.multi
        ? prev.includes(label)
          ? prev.filter(x => x !== label)
          : [...prev, label]
        : prev[0] === label
          ? []
          : [label],
    );
  return (
    <div className="flex flex-col gap-5" data-testid="flow-question">
      <h3 className="m-0 text-2xl font-semibold leading-snug text-typography-900">{card.text}</h3>
      {card.why && <p className="m-0 text-sm text-typography-700">{card.why}</p>}
      {card.researchNote && (
        <p className="m-0 border-0 border-l-2 border-solid border-primary-500 pl-3 text-sm text-typography-700">
          {card.researchNote}
        </p>
      )}
      {card.options.length > 0 && (
        <ul className="m-0 flex list-none flex-col gap-2 p-0" aria-label={c.choices}>
          {card.options.map((o, i) => {
            const on = picked.includes(o.label);
            return (
              <li key={o.label}>
                <Button
                  kind={on ? "primary" : "tertiary"}
                  onClick={() => toggle(o.label)}
                  aria-pressed={on}
                  data-testid="flow-option"
                >
                  {`${LETTERS[i] ?? i + 1}  ${o.label}`}
                </Button>
                {o.description && (
                  <p className="m-0 mt-1 pl-1 text-xs text-typography-700">{o.description}</p>
                )}
              </li>
            );
          })}
        </ul>
      )}
      <div
        onKeyDown={e => {
          if (e.key === "Enter" && !e.shiftKey) {
            e.preventDefault();
            void send();
          }
        }}
      >
        <TextArea
          id="flow-own"
          labelText={card.options.length ? c.orOwn : c.yourAnswer}
          placeholder={c.placeholder}
          rows={3}
          value={own}
          onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => setOwn(e.target.value)}
        />
      </div>
      <div className="flex items-center gap-3">
        <Button
          kind="primary"
          disabled={!words || busy}
          onClick={() => void send()}
          data-testid="flow-next"
        >
          {busy ? c.sending : c.next}
        </Button>
        <span className="text-xs text-typography-700">{c.enterHint}</span>
      </div>
    </div>
  );
};

/**
 * The Full Opportunity interview as a form, one question at a time (owner, 12-22: "more like a
 * typeform experience than a chat"). It reads the same interview as the idea page's chat and
 * answers it the same way: the question waiting is the one on screen, large, with its proposed
 * answers as lettered choices (several when the card allows) and a box for your own words. Enter
 * sends; Shift+Enter is a new line. A bar along the top shows how many checks are met. When every
 * needed check is met the owner makes it an Opportunity from here; nothing else submits it.
 */
export const InterviewFlow: React.FC<{ idea: HubIdea; onDone?: () => void }> = ({
  idea,
  onDone,
}) => {
  const { data, status, card } = useInterviewReply(idea.id);
  const [answer, answering] = useAnswerHubQuestionMutation();
  const [accept, accepting] = useAcceptHubOpportunityMutation();
  const [code, setCode] = useState<string | null>(null);

  const met = data?.piece?.met ?? 0;
  const checks = data?.piece?.checks ?? 0;
  const make = async () => {
    try {
      const out = await accept(idea.id).unwrap();
      setCode(out.code);
      onDone?.();
    } catch (error) {
      toast.error(hubErrorMessage(error, c.acceptFailed));
    }
  };

  let body: React.ReactNode;
  if (code || status?.kind === "opportunity") {
    body = <p className="m-0 text-xl font-semibold text-typography-900">{c.done(code ?? "")}</p>;
  } else if (status?.kind === "ready") {
    body = (
      <div className="flex flex-col gap-4">
        <p className="m-0 text-xl font-semibold text-typography-900">{c.ready}</p>
        {status.mine ? (
          <Button kind="primary" disabled={accepting.isLoading} onClick={() => void make()}>
            {accepting.isLoading ? c.making : c.make}
          </Button>
        ) : (
          <p className="m-0 text-sm text-typography-700">{c.waitsOnOwner}</p>
        )}
      </div>
    );
  } else if (card) {
    body = (
      <QuestionStep
        key={card.id}
        card={card}
        busy={answering.isLoading}
        onAnswer={async words => {
          try {
            await answer({ ideaId: idea.id, questionId: card.id, answer: words }).unwrap();
          } catch (error) {
            toast.error(hubErrorMessage(error, c.failed));
          }
        }}
      />
    );
  } else {
    body = (
      <div className="flex flex-col gap-3" data-testid="flow-working">
        <InlineLoading description={c.working} />
        <p className="m-0 text-sm text-typography-700">{c.workingNote}</p>
      </div>
    );
  }

  return (
    <div className="flex flex-1 flex-col gap-6" data-testid="interview-flow">
      {checks > 0 && (
        <div
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={checks}
          aria-valuenow={met}
          aria-label={c.progress(met, checks)}
          className="flex flex-col gap-1"
        >
          <span aria-hidden className="flex gap-1">
            {Array.from({ length: checks }, (_, i) => (
              <span
                key={i}
                className={`h-1.5 flex-1 ${i < met ? "bg-success-400" : "bg-background-tertiary"}`}
              />
            ))}
          </span>
          <span className="text-xs text-typography-700">{c.progress(met, checks)}</span>
        </div>
      )}
      <div className="my-auto flex flex-col justify-center">{body}</div>
    </div>
  );
};
