import React, { useState } from "react";

import { toast } from "sonner";

import { hubErrorMessage } from "@api/productHub";
import type { HubIdea } from "@api/productHubIdeas";
import {
  type HubInterview,
  useAnswerHubQuestionMutation,
  useStartHubInterviewMutation,
} from "@api/productHubInterview";

import { homeCopy } from "../copy";
import { Button } from "../HubButton";
import { InlineLoading, TextArea } from "../HubControls";
import { FoundSince, StillLooking } from "./AnswerFirst";
import { useInterviewReply } from "./IdeaInterview";
import { OwnerDecisionNext } from "./OwnerDecision";

const c = homeCopy.fullOpportunity.flow;

const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";

const QuestionStep: React.FC<{
  card: NonNullable<HubInterview["current"]>;
  busy: boolean;
  looking: boolean;
  onAnswer: (words: string) => Promise<void>;
}> = ({ card, busy, looking, onAnswer }) => {
  const [picked, setPicked] = useState<string[]>([]);
  const [own, setOwn] = useState("");
  // The pick goes with its explanation: a bare label ("Onboarding friction") says too little to the
  // checks and to whoever reads the PRD later.
  const said = (label: string) => {
    const about = card.options.find(o => o.label === label)?.description?.trim();
    return about ? `${label}: ${about}` : label;
  };
  const words = [...picked.map(said), own.trim()].filter(Boolean).join("\n");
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
        <span className="text-xs text-typography-700 max-md:hidden">{c.enterHint}</span>
      </div>
      {looking && <StillLooking />}
      {/* Under the button: arriving must never move what the person is about to press. */}
      {card.found && <FoundSince found={card.found} own={own} onOwn={setOwn} />}
    </div>
  );
};

/**
 * The Full Opportunity interview as a form, one question at a time (owner, 12-22: "more like a
 * typeform experience than a chat"). It reads the same interview as the idea page's chat and
 * answers it the same way: the question waiting is the one on screen, large, with its proposed
 * answers as lettered choices (several when the card allows) and a box for your own words. Enter
 * sends; Shift+Enter is a new line. A bar along the top shows how much of what the person is
 * asked is clear. Then the agent writes the rest, and its owner checks it and sends it to the product
 * owner from here.
 */
export const InterviewFlow: React.FC<{ idea: HubIdea; onDone?: () => void }> = ({
  idea,
  onDone,
}) => {
  const { data, status, card } = useInterviewReply(idea.id);
  const [answer, answering] = useAnswerHubQuestionMutation();
  const [start, starting] = useStartHubInterviewMutation();

  const met = data?.short?.clear ?? data?.piece?.met ?? 0;
  const checks = data?.short?.total ?? data?.piece?.checks ?? 0;
  // 12-22: all the person is asked is clear; the agent is writing the rest.
  const writing = !!data?.short && met >= checks;
  let body: React.ReactNode;
  if (status?.kind === "opportunity") {
    body = <p className="m-0 text-xl font-semibold text-typography-900">{c.done(status.code)}</p>;
  } else if (status?.kind === "ready") {
    body = <OwnerDecisionNext ideaId={idea.id} mine={status.mine} onSent={onDone} />;
  } else if (card) {
    body = (
      <QuestionStep
        key={card.id}
        card={card}
        busy={answering.isLoading}
        looking={!!data?.stillLooking}
        onAnswer={async words => {
          try {
            await answer({ ideaId: idea.id, questionId: card.id, answer: words }).unwrap();
          } catch (error) {
            toast.error(hubErrorMessage(error, c.failed));
          }
        }}
      />
    );
  } else if (status?.kind === "stopped") {
    body = (
      <div className="flex flex-col items-start gap-3" data-testid="flow-stopped">
        <p className="m-0 text-xl font-semibold text-typography-900">{c.stopped}</p>
        <p className="m-0 text-sm text-typography-700">{status.why}</p>
        <Button
          kind="primary"
          disabled={starting.isLoading}
          onClick={() =>
            start(idea.id)
              .unwrap()
              .catch(e => toast.error(hubErrorMessage(e, homeCopy.fullOpportunity.failed)))
          }
        >
          {c.startAgain}
        </Button>
      </div>
    );
  } else {
    body = (
      <div className="flex flex-col gap-3" data-testid="flow-working">
        <InlineLoading description={writing ? c.writing : c.working} />
        <p className="m-0 text-sm text-typography-700">{writing ? c.writingNote : c.workingNote}</p>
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
