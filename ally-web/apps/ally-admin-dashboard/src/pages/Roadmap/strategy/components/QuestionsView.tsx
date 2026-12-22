import React, { useState } from "react";

import { Button } from "@components/design-system-v2/adapters/Button";
import { InlineLoading } from "@components/design-system-v2/adapters/Controls";
import { SkeletonText } from "@components/design-system-v2/adapters/Feedback";
import type { StrategyAgentState } from "@types";

import { copy } from "../copy";
import { EvidenceDialog } from "./Evidence";
import { StatusStrip } from "./StatusStrip";
import { StrategyQuestionCard } from "./StrategyQuestionCard";
import { useAnswerQuestion } from "../hooks/useAnswerQuestion";

const Panel: React.FC<{
  title?: string;
  body: string;
  busy?: boolean;
  action?: React.ReactNode;
}> = ({ title, body, busy, action }) => (
  <div className="flex flex-col items-start gap-2 rounded-md border border-border-light bg-neutral-50 p-6">
    {title && (
      <div className="flex items-center gap-2">
        {busy && <InlineLoading aria-hidden description="" className="!min-h-0 !w-auto" />}
        <p className="m-0 text-base font-semibold text-typography-900">{title}</p>
      </div>
    )}
    <p className="m-0 max-w-2xl text-sm text-typography-700">{body}</p>
    {action}
  </div>
);

/**
 * The owner's 10 live questions in slot order (spec §7.5, §12). Answering keeps the card up as
 * "saving" until the server's refreshed feed, with the slot already refilled, replaces it.
 * Before the agent has read the product, or when the feed is empty, it says why in plain words.
 */
export const QuestionsView: React.FC<{
  state: StrategyAgentState | undefined;
  isLoading: boolean;
  isError: boolean;
  onOpenSettings: () => void;
}> = ({ state, isLoading, isError, onOpenSettings }) => {
  const { answer, sending, errors } = useAnswerQuestion();
  const [evidenceId, setEvidenceId] = useState<string | null>(null);

  if (!state) {
    if (isLoading || !isError) {
      return (
        <div aria-busy="true" aria-label={copy.loading}>
          <SkeletonText paragraph lineCount={6} />
        </div>
      );
    }
    return (
      <p role="alert" className="m-0 text-sm text-typography-900">
        {copy.stateFailed}
      </p>
    );
  }

  const feed = [...(state.feed ?? [])].sort((a, b) => a.slot - b.slot);
  const discovery = state.discovery?.status ?? "done";
  const settingsButton = (
    <Button kind="tertiary" size="sm" onClick={onOpenSettings}>
      {copy.openSettings}
    </Button>
  );

  let empty: React.ReactNode = null;
  if (feed.length === 0) {
    if (discovery === "not_started" || discovery === "running") {
      empty = (
        <Panel
          title={copy.discovery[discovery].title}
          body={copy.discovery[discovery].body}
          busy={discovery === "running"}
        />
      );
    } else if (discovery === "failed") {
      empty = (
        <Panel
          title={copy.discovery.failed.title}
          body={copy.discovery.failed.body}
          action={settingsButton}
        />
      );
    } else if (state.paused) {
      empty = <Panel body={copy.emptyFeedPaused} action={settingsButton} />;
    } else if (state.budget?.level === "exhausted") {
      empty = <Panel body={copy.emptyFeedExhausted} action={settingsButton} />;
    } else {
      empty = <Panel body={copy.emptyFeed} busy={Boolean(state.activeRun)} />;
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <StatusStrip state={state} />
      {empty ?? (
        <section aria-label={copy.questions.feedLabel} className="flex flex-col gap-4">
          {feed.map(question => (
            <StrategyQuestionCard
              key={question.id}
              question={question}
              sending={Boolean(sending[question.id])}
              error={errors[question.id] ?? null}
              onAnswer={body => void answer(question.id, body)}
              onOpenEvidence={setEvidenceId}
            />
          ))}
        </section>
      )}
      <EvidenceDialog id={evidenceId} onClose={() => setEvidenceId(null)} />
    </div>
  );
};
